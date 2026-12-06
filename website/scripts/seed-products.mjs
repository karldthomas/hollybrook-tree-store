// Seeds the deployed Inventory table from the repository's fictional catalog.
// The orchestrator runs this after the data stack and can skip non-empty tables.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { BatchWriteCommand, DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const productsPath = path.resolve(scriptDirectory, '../../infra/seed-products.json')
const tableName = process.env.INVENTORY_TABLE

if (!tableName) {
  throw new Error('Set INVENTORY_TABLE to the deployed inventory table name before seeding.')
}

const products = JSON.parse(await fs.readFile(productsPath, 'utf8')).map((product) => ({
  ...product,
  inventoryKey: `PRODUCT#${product.productId}`,
  recordType: 'PRODUCT',
}))
const client = DynamoDBDocumentClient.from(new DynamoDBClient({}))

if (process.env.SEED_IF_EMPTY === 'true') {
  const existing = await client.send(new ScanCommand({ TableName: tableName, Select: 'COUNT', Limit: 1 }))
  if ((existing.Count ?? 0) > 0) {
    console.log(`Skipped product seed because ${tableName} already contains data.`)
    process.exit(0)
  }
}

for (let index = 0; index < products.length; index += 25) {
  const batch = products.slice(index, index + 25)
  await client.send(
    new BatchWriteCommand({
      RequestItems: {
        [tableName]: batch.map((Item) => ({ PutRequest: { Item } })),
      },
    }),
  )
}

console.log(`Seeded ${products.length} products into ${tableName}.`)
