/**
 * Checkout use case for authoritative pricing, conditional reservation, order
 * persistence, idempotent replay, and OrderPlaced publication. The service is
 * independent of storage so local tests and AWS repositories share the flow.
 */
import { createHash, randomUUID } from 'node:crypto'
import { BackendError, InsufficientInventoryError, OrderConflictError } from './errors'
import { RepositoryInventoryCommandService } from './inventory-command'
import type { BackendRepositories } from './repositories'
import type { OrderLineRecord, PlaceOrderRequest, ReservationRecord, StoredOrder } from './types'

export const MAX_TREES_PER_ORDER = 6
const MAX_IDEMPOTENCY_KEY_LENGTH = 128

export interface BackendLogger {
  info(message: string, fields?: Record<string, unknown>): void
  error(message: string, fields?: Record<string, unknown>): void
}

const consoleLogger: BackendLogger = {
  info(message, fields) {
    console.info(JSON.stringify({ level: 'info', message, ...fields }))
  },
  error(message, fields) {
    console.error(JSON.stringify({ level: 'error', message, ...fields }))
  },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validatePlaceOrderRequest(input: unknown): PlaceOrderRequest {
  const fieldErrors: Record<string, string> = {}
  if (!isRecord(input)) {
    throw new BackendError('VALIDATION_ERROR', 'The order request must be a JSON object.', { fieldErrors: { request: 'Invalid request.' } })
  }

  const rawItems = input.items
  const items: Array<{ productId: string; quantity: number }> = []
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    fieldErrors.items = 'Your cart is empty.'
  } else {
    rawItems.forEach((rawLine, index) => {
      if (!isRecord(rawLine)) {
        fieldErrors[`items.${index}`] = 'Each item must include a product ID and quantity.'
        return
      }
      const productId = typeof rawLine.productId === 'string' ? rawLine.productId.trim() : ''
      const quantity = rawLine.quantity
      if (!productId || productId.length > 120) {
        fieldErrors[`items.${index}.productId`] = 'Enter a valid product ID.'
      }
      if (!Number.isInteger(quantity) || (quantity as number) < 1) {
        fieldErrors[`items.${index}.quantity`] = 'Quantity must be a whole number of at least 1.'
      }
      if (productId && Number.isInteger(quantity) && (quantity as number) >= 1) items.push({ productId, quantity: quantity as number })
    })
  }

  const idempotencyKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : ''
  if (!idempotencyKey || idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    fieldErrors.idempotencyKey = 'A valid idempotency key is required.'
  }

  const duplicateIds = items.filter((line, index) => items.findIndex((candidate) => candidate.productId === line.productId) !== index)
  if (duplicateIds.length > 0) fieldErrors.items = 'Add each tree to the order only once.'

  const totalQuantity = items.reduce((sum, line) => sum + line.quantity, 0)
  if (totalQuantity > MAX_TREES_PER_ORDER) {
    fieldErrors.items = `Orders are limited to ${MAX_TREES_PER_ORDER} trees so we can schedule pickup. You have ${totalQuantity}.`
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new BackendError('VALIDATION_ERROR', 'Please fix the highlighted order fields.', { fieldErrors })
  }

  return { items, idempotencyKey }
}

function correlationId(value: string | undefined) {
  return value && value.length <= 128 ? value : randomUUID()
}

function stableIdentifier(prefix: string, customerId: string, idempotencyKey: string) {
  const digest = createHash('sha256').update(`${customerId}:${idempotencyKey}`).digest('hex').slice(0, 16).toUpperCase()
  return `${prefix}-${digest}`
}

export async function placeOrder(
  customerId: string,
  input: unknown,
  repositories: BackendRepositories,
  options: { correlationId?: string; logger?: BackendLogger } = {},
): Promise<StoredOrder> {
  const request = validatePlaceOrderRequest(input)
  const correlation = correlationId(options.correlationId)
  const logger = options.logger ?? consoleLogger

  const existing = await repositories.orders.findByIdempotencyKey(customerId, request.idempotencyKey)
  if (existing) {
    logger.info('order.idempotent_replay', { correlationId: correlation, orderId: existing.orderId })
    return existing
  }

  const catalog = await Promise.all(request.items.map((line) => repositories.products.get(line.productId)))
  const fieldErrors: Record<string, string> = {}
  const unavailable: NonNullable<ConstructorParameters<typeof InsufficientInventoryError>[0]> = []
  const orderLines: OrderLineRecord[] = []

  request.items.forEach((line, index) => {
    const product = catalog[index]
    if (!product) {
      fieldErrors[line.productId] = 'This tree is no longer listed.'
      return
    }
    if (line.quantity > product.availableQuantity || product.reservationState === 'RESERVED' || product.reservationState === 'SOLD_OUT') {
      unavailable.push({
        productId: product.productId,
        name: product.name,
        requested: line.quantity,
        available: product.availableQuantity,
      })
      return
    }
    orderLines.push({
      productId: product.productId,
      name: product.name,
      quantity: line.quantity,
      unitPriceCents: product.priceCents,
    })
  })

  if (Object.keys(fieldErrors).length > 0) {
    throw new BackendError('VALIDATION_ERROR', 'One of the trees in your cart is no longer listed.', { fieldErrors })
  }
  if (unavailable.length > 0) throw new InsufficientInventoryError(unavailable)

  const orderId = stableIdentifier('ORD', customerId, request.idempotencyKey)
  const reservation: ReservationRecord = {
    reservationId: stableIdentifier('RSV', customerId, request.idempotencyKey),
    orderId,
    customerId,
    lines: orderLines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
    state: 'RESERVED',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
  }

  const inventoryCommands =
    repositories.inventoryCommands ?? new RepositoryInventoryCommandService(repositories.products, repositories.reservations)
  await inventoryCommands.reserve(reservation)

  const order: StoredOrder = {
    customerId,
    orderId,
    items: orderLines,
    merchandiseSubtotalCents: orderLines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0),
    status: 'PLACED',
    idempotencyKey: request.idempotencyKey,
    createdAt: new Date().toISOString(),
    reservationId: reservation.reservationId,
    eventStatus: 'PENDING',
  }

  try {
    await repositories.orders.create(order)
  } catch (error) {
    try {
      await inventoryCommands.release(reservation.reservationId)
    } catch (releaseError) {
      logger.error('order.reservation_release_failed', { correlationId: correlation, orderId: order.orderId })
      throw releaseError
    }
    if (error instanceof OrderConflictError) {
      const replay = await repositories.orders.findByIdempotencyKey(customerId, request.idempotencyKey)
      if (replay) return replay
    }
    throw error
  }

  try {
    await repositories.events.publish(order)
    await repositories.orders.markEventPublished(order.orderId, order.customerId)
  } catch (eventError) {
    logger.error('order.event_publish_failed', { correlationId: correlation, orderId: order.orderId })
    // The order remains placed with a PENDING event so the failed publication
    // is visible for diagnosis; this demo has no automatic publisher retry.
    void eventError
  }

  logger.info('order.placed', { correlationId: correlation, orderId: order.orderId })
  return order
}
