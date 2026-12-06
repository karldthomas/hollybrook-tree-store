import { describe, expect, it } from 'vitest'
import { handleApiRequest } from './handler'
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

describe('authenticated customer state', () => {
  it('rejects customer routes without a verified or local mock identity', async () => {
    const response = await handleApiRequest({ method: 'GET', path: '/me/cart' }, makeRepositories())
    expect(response.statusCode).toBe(401)
    expect(JSON.parse(response.body)).toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('normalizes a cart against catalog data and isolates subjects', async () => {
    const repositories = makeRepositories()
    const saved = await handleApiRequest(
      {
        method: 'PUT',
        path: '/me/cart',
        authorization: 'Bearer mock-id-token.customer-a',
        body: { items: [{ productId: 'fraser-fir-6', quantity: 2 }] },
      },
      repositories,
    )
    expect(saved.statusCode).toBe(200)
    expect(JSON.parse(saved.body)).toMatchObject({ items: [{ productId: 'fraser-fir-6', price: 8900, quantity: 2 }] })

    const otherCustomer = await handleApiRequest(
      { method: 'GET', path: '/me/cart', authorization: 'Bearer mock-id-token.customer-b' },
      repositories,
    )
    expect(otherCustomer.statusCode).toBe(200)
    expect(JSON.parse(otherCustomer.body)).toMatchObject({ items: [] })
  })

  it('creates and updates only the authenticated customer profile', async () => {
    const repositories = makeRepositories()
    const initial = await handleApiRequest(
      { method: 'GET', path: '/me/profile', authorization: 'Bearer mock-id-token.customer-a' },
      repositories,
    )
    expect(initial.statusCode).toBe(200)
    expect(JSON.parse(initial.body)).toMatchObject({ displayName: 'Demo customer' })

    const updated = await handleApiRequest(
      {
        method: 'PATCH',
        path: '/me/profile',
        authorization: 'Bearer mock-id-token.customer-a',
        body: {
          displayName: 'Demo Buyer',
          phoneNumber: '',
          contactPreferences: { orderUpdatesByEmail: true, orderUpdatesBySms: false, seasonalNews: true },
        },
      },
      repositories,
    )
    expect(updated.statusCode).toBe(200)
    expect(JSON.parse(updated.body)).toMatchObject({ displayName: 'Demo Buyer' })
  })
})
