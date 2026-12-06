/**
 * DynamoDB implementations of the catalog, reservation, order, and customer
 * repositories. This module also wires the Order Lambda to the Inventory
 * Lambda and SNS publisher when AWS environment variables are present.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb'
import { InsufficientInventoryError, OrderConflictError } from './errors'
import type { Cart, CustomerProfile } from '@/lib/types'
import type {
  CustomerCartRecord,
  CustomerProfileRecord,
  OrderLineRecord,
  ProductRecord,
  ReservationRecord,
  StoredOrder,
} from './types'
import type {
  BackendRepositories,
  CustomerRepository,
  OrderRepository,
  ProductRepository,
  ReservationRepository,
} from './repositories'
import { SnsOrderEventPublisher } from './event-publisher'
import { LambdaInventoryCommandService } from './inventory-command-client'

const IDEMPOTENCY_INDEX_NAME = 'IdempotencyIndex'
const PRODUCT_PREFIX = 'PRODUCT#'
const RESERVATION_PREFIX = 'RESERVATION#'

function productFromItem(item: Record<string, unknown> | undefined): ProductRecord | null {
  if (!item || item.recordType === 'RESERVATION' || typeof item.productId !== 'string') return null
  const priceCents = typeof item.priceCents === 'number' ? item.priceCents : Number(item.price ?? 0)
  const availableQuantity = Number(item.availableQuantity ?? 0)
  const reservationState = item.reservationState
  return {
    productId: item.productId,
    name: String(item.name ?? ''),
    description: String(item.description ?? ''),
    height: String(item.height ?? ''),
    priceCents,
    imageS3Key: String(item.imageS3Key ?? ''),
    availableQuantity,
    reservationState:
      reservationState === 'RESERVED' || reservationState === 'SOLD_OUT' || reservationState === 'LOW_STOCK'
        ? reservationState
        : availableQuantity <= 0
          ? 'SOLD_OUT'
          : availableQuantity <= 3
            ? 'LOW_STOCK'
            : 'AVAILABLE',
  }
}

function orderFromItem(item: Record<string, unknown> | undefined): StoredOrder | null {
  if (!item || typeof item.customerId !== 'string' || typeof item.orderId !== 'string') return null
  const items = Array.isArray(item.items) ? item.items : []
  return {
    customerId: item.customerId,
    orderId: item.orderId,
    items: items.map((line) => {
      const value = line as Record<string, unknown>
      return {
        productId: String(value.productId ?? ''),
        name: String(value.name ?? ''),
        quantity: Number(value.quantity ?? 0),
        unitPriceCents: Number(value.unitPriceCents ?? value.unitPrice ?? 0),
      }
    }),
    merchandiseSubtotalCents: Number(item.merchandiseSubtotalCents ?? item.merchandiseSubtotal ?? 0),
    status: item.status === 'PLACED' ? 'PLACED' : 'PLACED',
    idempotencyKey: String(item.idempotencyKey ?? ''),
    createdAt: String(item.createdAt ?? ''),
    reservationId: String(item.reservationId ?? ''),
    eventStatus: item.eventStatus === 'PUBLISHED' ? 'PUBLISHED' : 'PENDING',
  }
}

function isTransactionCanceled(error: unknown) {
  return error instanceof Error && error.name === 'TransactionCanceledException'
}

function nextReservationState(availableQuantity: number): ProductRecord['reservationState'] {
  if (availableQuantity <= 0) return 'SOLD_OUT'
  if (availableQuantity <= 3) return 'LOW_STOCK'
  return 'AVAILABLE'
}

export class DynamoProductRepository implements ProductRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async listAvailable() {
    const result = await this.client.send(
      new ScanCommand({
        TableName: this.tableName,
        FilterExpression:
          '(recordType = :product OR attribute_not_exists(recordType)) AND availableQuantity > :zero AND reservationState <> :reserved AND reservationState <> :soldOut',
        ExpressionAttributeValues: { ':product': 'PRODUCT', ':zero': 0, ':reserved': 'RESERVED', ':soldOut': 'SOLD_OUT' },
      }),
    )
    return (result.Items ?? []).map((item) => productFromItem(item as Record<string, unknown>)).filter(Boolean) as ProductRecord[]
  }

  async get(productId: string) {
    const result = await this.client.send(new GetCommand({ TableName: this.tableName, Key: { inventoryKey: `${PRODUCT_PREFIX}${productId}` } }))
    return productFromItem(result.Item as Record<string, unknown> | undefined)
  }

  async reserve(lines: OrderLineRecord[]) {
    const products = await Promise.all(lines.map((line) => this.get(line.productId)))
    const shortages: NonNullable<ConstructorParameters<typeof InsufficientInventoryError>[0]> = []

    lines.forEach((line, index) => {
      const product = products[index]
      const available = product?.availableQuantity ?? 0
      if (!product || line.quantity > available || product.reservationState === 'RESERVED' || product.reservationState === 'SOLD_OUT') {
        shortages.push({ productId: line.productId, name: product?.name ?? 'Tree', requested: line.quantity, available })
      }
    })
    if (shortages.length > 0) throw new InsufficientInventoryError(shortages)

    const transactItems = lines.map((line, index) => {
      const product = products[index] as ProductRecord
      const nextAvailable = product.availableQuantity - line.quantity
      return {
        Update: {
          TableName: this.tableName,
          Key: { inventoryKey: `${PRODUCT_PREFIX}${line.productId}` },
          UpdateExpression: 'SET availableQuantity = :nextAvailable, reservationState = :nextState',
          ConditionExpression:
            'attribute_exists(inventoryKey) AND availableQuantity = :expectedAvailable AND availableQuantity >= :quantity AND reservationState <> :reserved AND reservationState <> :soldOut',
          ExpressionAttributeValues: {
            ':nextAvailable': nextAvailable,
            ':nextState': nextReservationState(nextAvailable),
            ':expectedAvailable': product.availableQuantity,
            ':quantity': line.quantity,
            ':reserved': 'RESERVED',
            ':soldOut': 'SOLD_OUT',
          },
        },
      }
    })

    try {
      await this.client.send(new TransactWriteCommand({ TransactItems: transactItems }))
    } catch (error) {
      if (!isTransactionCanceled(error)) throw error
      const current = await Promise.all(lines.map((line) => this.get(line.productId)))
      const currentShortages = lines.flatMap((line, index) => {
        const product = current[index]
        const available = product?.availableQuantity ?? 0
        return !product || line.quantity > available || product.reservationState === 'RESERVED' || product.reservationState === 'SOLD_OUT'
          ? [{ productId: line.productId, name: product?.name ?? 'Tree', requested: line.quantity, available }]
          : []
      })
      throw new InsufficientInventoryError(currentShortages.length > 0 ? currentShortages : shortages)
    }
  }

  async release(lines: OrderLineRecord[]) {
    const products = await Promise.all(lines.map((line) => this.get(line.productId)))
    const transactItems = lines.flatMap((line, index) => {
      const product = products[index]
      if (!product) return []
      const nextAvailable = product.availableQuantity + line.quantity
      return [
        {
          Update: {
            TableName: this.tableName,
            Key: { inventoryKey: `${PRODUCT_PREFIX}${line.productId}` },
            UpdateExpression: 'SET availableQuantity = :nextAvailable, reservationState = :nextState',
            ConditionExpression: 'attribute_exists(inventoryKey) AND availableQuantity = :expectedAvailable',
            ExpressionAttributeValues: {
              ':nextAvailable': nextAvailable,
              ':nextState': nextReservationState(nextAvailable),
              ':expectedAvailable': product.availableQuantity,
            },
          },
        },
      ]
    })
    if (transactItems.length > 0) await this.client.send(new TransactWriteCommand({ TransactItems: transactItems }))
  }
}

export class DynamoOrderRepository implements OrderRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async findByIdempotencyKey(customerId: string, idempotencyKey: string) {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: IDEMPOTENCY_INDEX_NAME,
        KeyConditionExpression: 'idempotencyKey = :idempotencyKey AND customerId = :customerId',
        ExpressionAttributeValues: { ':idempotencyKey': idempotencyKey, ':customerId': customerId },
        Limit: 1,
      }),
    )
    return orderFromItem(result.Items?.[0] as Record<string, unknown> | undefined)
  }

  async create(order: StoredOrder) {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: order,
          ConditionExpression: 'attribute_not_exists(customerId) AND attribute_not_exists(orderId)',
        }),
      )
    } catch (error) {
      if (error instanceof Error && error.name === 'ConditionalCheckFailedException') throw new OrderConflictError()
      throw error
    }
  }

  async markEventPublished(orderId: string, customerId: string) {
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { customerId, orderId },
        UpdateExpression: 'SET eventStatus = :published',
        ExpressionAttributeValues: { ':published': 'PUBLISHED' },
      }),
    )
  }

}

export class DynamoCustomerRepository implements CustomerRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async getCart(customerId: string): Promise<CustomerCartRecord | null> {
    const result = await this.client.send(new GetCommand({ TableName: this.tableName, Key: { customerId, entityType: 'CART' } }))
    const item = result.Item as Record<string, unknown> | undefined
    if (!item) return null
    return {
      customerId,
      items: (Array.isArray(item.items) ? item.items : []) as Cart['items'],
      updatedAt: String(item.updatedAt ?? new Date().toISOString()),
    }
  }

  async putCart(cart: CustomerCartRecord) {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: { customerId: cart.customerId, entityType: 'CART', items: cart.items, updatedAt: cart.updatedAt },
      }),
    )
  }

  async getProfile(customerId: string): Promise<CustomerProfileRecord | null> {
    const result = await this.client.send(new GetCommand({ TableName: this.tableName, Key: { customerId, entityType: 'PROFILE' } }))
    const item = result.Item as Record<string, unknown> | undefined
    if (!item) return null
    return {
      customerId,
      updatedAt: String(item.updatedAt ?? new Date().toISOString()),
      profile: {
        displayName: String(item.displayName ?? 'Hollybrook customer'),
        email: String(item.email ?? ''),
        phoneNumber: String(item.phoneNumber ?? ''),
        contactPreferences: (item.contactPreferences ?? {
          orderUpdatesByEmail: true,
          orderUpdatesBySms: false,
          seasonalNews: false,
        }) as CustomerProfile['contactPreferences'],
      },
    }
  }

  async createProfile(profile: CustomerProfileRecord) {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            customerId: profile.customerId,
            entityType: 'PROFILE',
            ...profile.profile,
            updatedAt: profile.updatedAt,
          },
          ConditionExpression: 'attribute_not_exists(customerId)',
        }),
      )
    } catch (error) {
      if (error instanceof Error && error.name === 'ConditionalCheckFailedException') throw new Error('PROFILE_EXISTS')
      throw error
    }
  }

  async updateProfile(profile: CustomerProfileRecord) {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          customerId: profile.customerId,
          entityType: 'PROFILE',
          ...profile.profile,
          updatedAt: profile.updatedAt,
        },
      }),
    )
  }
}

export class DynamoReservationRepository implements ReservationRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async create(reservation: ReservationRecord) {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: { inventoryKey: `${RESERVATION_PREFIX}${reservation.reservationId}`, recordType: 'RESERVATION', ...reservation },
        ConditionExpression: 'attribute_not_exists(inventoryKey)',
      }),
    )
  }

  async get(reservationId: string) {
    const result = await this.client.send(
      new GetCommand({ TableName: this.tableName, Key: { inventoryKey: `${RESERVATION_PREFIX}${reservationId}` } }),
    )
    const item = result.Item as Record<string, unknown> | undefined
    if (!item) return null
    return {
      reservationId: String(item.reservationId),
      orderId: String(item.orderId),
      customerId: String(item.customerId),
      lines: (Array.isArray(item.lines) ? item.lines : []) as ReservationRecord['lines'],
      state: item.state as ReservationRecord['state'],
      createdAt: String(item.createdAt),
      expiresAt: String(item.expiresAt),
    }
  }

  async finalize(reservationId: string) {
    return this.transition(reservationId, 'COMMITTED')
  }

  async release(reservationId: string) {
    return this.transition(reservationId, 'RELEASED')
  }

  private async transition(reservationId: string, nextState: 'COMMITTED' | 'RELEASED') {
    try {
      const result = await this.client.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { inventoryKey: `${RESERVATION_PREFIX}${reservationId}` },
          UpdateExpression: 'SET #state = :nextState',
          ConditionExpression: '#state = :reserved',
          ExpressionAttributeNames: { '#state': 'state' },
          ExpressionAttributeValues: { ':nextState': nextState, ':reserved': 'RESERVED' },
          ReturnValues: 'ALL_NEW',
        }),
      )
      return this.getFromItem(result.Attributes as Record<string, unknown> | undefined)
    } catch (error) {
      if (!(error instanceof Error && error.name === 'ConditionalCheckFailedException')) throw error
      return this.get(reservationId)
    }
  }

  private getFromItem(item: Record<string, unknown> | undefined): ReservationRecord | null {
    if (!item) return null
    return {
      reservationId: String(item.reservationId),
      orderId: String(item.orderId),
      customerId: String(item.customerId),
      lines: (Array.isArray(item.lines) ? item.lines : []) as ReservationRecord['lines'],
      state: item.state as ReservationRecord['state'],
      createdAt: String(item.createdAt),
      expiresAt: String(item.expiresAt),
    }
  }
}

export function createDynamoRepositories(): BackendRepositories {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
  const inventoryTable = process.env.INVENTORY_TABLE
  const customersTable = process.env.CUSTOMERS_TABLE
  const ordersTable = process.env.ORDERS_TABLE
  if (!inventoryTable || !customersTable || !ordersTable) {
    throw new Error('INVENTORY_TABLE, CUSTOMERS_TABLE, and ORDERS_TABLE must be configured together.')
  }
  const events = new SnsOrderEventPublisher(process.env.ORDER_EVENTS_TOPIC_ARN)
  const inventoryCommands = process.env.INVENTORY_FUNCTION_NAME
    ? new LambdaInventoryCommandService(process.env.INVENTORY_FUNCTION_NAME)
    : undefined
  return {
    products: new DynamoProductRepository(client, inventoryTable),
    orders: new DynamoOrderRepository(client, ordersTable),
    customers: new DynamoCustomerRepository(client, customersTable),
    reservations: new DynamoReservationRepository(client, inventoryTable),
    events,
    inventoryCommands,
  }
}
