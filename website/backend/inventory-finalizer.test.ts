import { describe, expect, it } from 'vitest'
import { finalizeInventoryEvent } from './inventory-finalizer'
import {
  InMemoryCustomerRepository,
  InMemoryOrderEventPublisher,
  InMemoryOrderRepository,
  InMemoryProductRepository,
  InMemoryReservationRepository,
  type BackendRepositories,
} from './repositories'
import { products as seedProducts } from '@/lib/mock/products'
import { toProductRecord } from './types'

function makeRepositories(): BackendRepositories {
  return {
    products: new InMemoryProductRepository(seedProducts.map(toProductRecord)),
    orders: new InMemoryOrderRepository(),
    customers: new InMemoryCustomerRepository(),
    reservations: new InMemoryReservationRepository(),
    events: new InMemoryOrderEventPublisher(),
  }
}

describe('inventory finalizer', () => {
  it('commits an existing reservation and treats duplicate delivery as a no-op', async () => {
    const repositories = makeRepositories()
    await repositories.reservations.create({
      reservationId: 'RSV-test',
      orderId: 'ORD-test',
      customerId: 'customer-test',
      lines: [{ productId: 'fraser-fir-6', quantity: 1 }],
      state: 'RESERVED',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
    })

    const event = {
      eventType: 'OrderPlaced',
      eventId: 'ORDER_PLACED#ORD-test',
      orderId: 'ORD-test',
      reservationId: 'RSV-test',
    }
    await finalizeInventoryEvent({ Records: [{ body: JSON.stringify({ Message: JSON.stringify(event) }) }] }, repositories)
    await finalizeInventoryEvent({ Records: [{ body: JSON.stringify(event) }] }, repositories)

    expect((await repositories.reservations.get('RSV-test'))?.state).toBe('COMMITTED')
  })
})
