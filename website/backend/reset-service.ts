/**
 * Demo-only reset workflow. It clears the three DynamoDB domain tables, reseeds
 * inventory, and purges event queues while intentionally preserving Cognito,
 * S3 assets, and infrastructure.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { SQSClient, PurgeQueueCommand } from '@aws-sdk/client-sqs'
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  ScanCommand,
  type BatchWriteWriteRequest,
  type NativeAttributeValue,
} from '@aws-sdk/lib-dynamodb'
import { products as seedProducts } from '@/lib/mock/products'
import { resetRuntimeRepositories } from './runtime'
import { toProductRecord } from './types'

const MAX_BATCH_SIZE = 25

type ResetTable = {
  name: string
  keyNames: string[]
}

export interface ResetSummary {
  mode: 'dynamodb' | 'memory'
  deleted: {
    customers: number
    inventory: number
    orders: number
  }
  seededProducts: number
  purgedQueues: number
}

function tableFromEnvironment(name: string, keyNames: string[]): ResetTable | null {
  const tableName = process.env[name]
  return tableName ? { name: tableName, keyNames } : null
}

function configuredTables() {
  const customers = tableFromEnvironment('CUSTOMERS_TABLE', ['customerId', 'entityType'])
  const inventory = tableFromEnvironment('INVENTORY_TABLE', ['inventoryKey'])
  const orders = tableFromEnvironment('ORDERS_TABLE', ['customerId', 'orderId'])
  return customers && inventory && orders ? { customers, inventory, orders } : null
}

async function scanKeys(client: DynamoDBDocumentClient, table: ResetTable) {
  const keys: Record<string, NativeAttributeValue>[] = []
  let exclusiveStartKey: Record<string, NativeAttributeValue> | undefined

  do {
    const result = await client.send(
      new ScanCommand({
        TableName: table.name,
        ProjectionExpression: table.keyNames.join(', '),
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      }),
    )
    for (const item of result.Items ?? []) {
      const key = Object.fromEntries(
        table.keyNames
          .map((keyName) => [keyName, item[keyName]])
          .filter((entry): entry is [string, NativeAttributeValue] => entry[1] !== undefined),
      )
      if (Object.keys(key).length === table.keyNames.length) keys.push(key)
    }
    exclusiveStartKey = result.LastEvaluatedKey as Record<string, NativeAttributeValue> | undefined
  } while (exclusiveStartKey)

  return keys
}

async function batchWrite(client: DynamoDBDocumentClient, tableName: string, requests: BatchWriteWriteRequest[]) {
  let pending = requests
  let attempt = 0

  while (pending.length > 0) {
    const result = await client.send(
      new BatchWriteCommand({
        RequestItems: { [tableName]: pending.slice(0, MAX_BATCH_SIZE) },
      }),
    )
    const unprocessed = (result.UnprocessedItems?.[tableName] ?? []) as BatchWriteWriteRequest[]
    pending = [...unprocessed, ...pending.slice(MAX_BATCH_SIZE)]
    if (pending.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(1000, 50 * 2 ** attempt)))
      attempt += 1
    }
  }
}

async function deleteTable(client: DynamoDBDocumentClient, table: ResetTable) {
  const keys = await scanKeys(client, table)
  const requests = keys.map((Key) => ({ DeleteRequest: { Key } }))
  await batchWrite(client, table.name, requests)
  return keys.length
}

async function seedInventory(client: DynamoDBDocumentClient, tableName: string) {
  const requests = seedProducts.map((product) => {
    const record = toProductRecord(product)
    const Item: Record<string, NativeAttributeValue> = {
      inventoryKey: `PRODUCT#${record.productId}`,
      recordType: 'PRODUCT',
      ...record,
    }
    return { PutRequest: { Item } }
  })
  await batchWrite(client, tableName, requests)
  return requests.length
}

async function purgeQueue(queueUrl: string | undefined) {
  if (!queueUrl) return false
  const client = new SQSClient({})
  try {
    await client.send(new PurgeQueueCommand({ QueueUrl: queueUrl }))
  } catch (error) {
    if (!(error instanceof Error && error.name === 'PurgeQueueInProgress')) throw error
  }
  return true
}

/**
 * Deletes demo-domain records and restores the deterministic seed catalog.
 * Cognito users, S3 assets, and infrastructure are intentionally untouched.
 */
export async function resetDemoData(): Promise<ResetSummary> {
  const tables = configuredTables()
  if (!tables) {
    resetRuntimeRepositories()
    return {
      mode: 'memory',
      deleted: { customers: 0, inventory: 0, orders: 0 },
      seededProducts: seedProducts.length,
      purgedQueues: 0,
    }
  }

  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))
  const deletedOrders = await deleteTable(client, tables.orders)
  const deletedCustomers = await deleteTable(client, tables.customers)
  const deletedInventory = await deleteTable(client, tables.inventory)
  const seededProducts = await seedInventory(client, tables.inventory.name)

  const purgedQueues =
    Number(await purgeQueue(process.env.INVENTORY_FINALIZER_QUEUE_URL)) +
    Number(await purgeQueue(process.env.INVENTORY_FINALIZER_DLQ_URL))

  return {
    mode: 'dynamodb',
    deleted: { customers: deletedCustomers, inventory: deletedInventory, orders: deletedOrders },
    seededProducts,
    purgedQueues,
  }
}
