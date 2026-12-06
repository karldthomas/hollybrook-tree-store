/**
 * Selects the runtime adapter: DynamoDB plus AWS service clients when table
 * environment variables exist, or deterministic in-memory repositories for
 * local mock mode and tests.
 */
import { products as seedProducts } from '@/lib/mock/products'
import { createDynamoRepositories } from './dynamo-repositories'
import {
  InMemoryCustomerRepository,
  InMemoryOrderEventPublisher,
  InMemoryOrderRepository,
  InMemoryProductRepository,
  InMemoryReservationRepository,
  type BackendRepositories,
} from './repositories'
import { toProductRecord } from './types'

let repositories: BackendRepositories | null = null

export function getRuntimeRepositories(): BackendRepositories {
  if (repositories) return repositories

  if (process.env.INVENTORY_TABLE && process.env.CUSTOMERS_TABLE && process.env.ORDERS_TABLE) {
    repositories = createDynamoRepositories()
  } else {
    repositories = {
      products: new InMemoryProductRepository(seedProducts.map(toProductRecord)),
      orders: new InMemoryOrderRepository(),
      customers: new InMemoryCustomerRepository(),
      reservations: new InMemoryReservationRepository(),
      events: new InMemoryOrderEventPublisher(),
    }
  }
  return repositories
}

export function resetRuntimeRepositories() {
  repositories = null
}
