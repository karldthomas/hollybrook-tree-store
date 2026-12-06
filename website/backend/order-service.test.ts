import { describe, expect, it } from 'vitest'
import { handleApiRequest } from './handler'
import { BackendError, InsufficientInventoryError } from './errors'
import { MAX_TREES_PER_ORDER, placeOrder, validatePlaceOrderRequest } from './order-service'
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

describe('order service contracts', () => {
  it('validates malformed requests and the order-size limit', () => {
    expect(() => validatePlaceOrderRequest({ items: [], idempotencyKey: 'empty' })).toThrow(BackendError)
    expect(() =>
      validatePlaceOrderRequest({
        items: [{ productId: 'fraser-fir-6', quantity: MAX_TREES_PER_ORDER + 1 }],
        idempotencyKey: 'too-many',
      }),
    ).toThrow(/highlighted order fields/)
    expect(() => validatePlaceOrderRequest({ items: [{ productId: 'tree', quantity: 1 }] })).toThrow(BackendError)
  })

  it('returns only available catalog products', async () => {
    const repositories = makeRepositories()
    const response = await handleApiRequest({ method: 'GET', path: '/products' }, repositories)
    expect(response.statusCode).toBe(200)
    const products = JSON.parse(response.body) as Array<{ productId: string }>
    expect(products.map((product) => product.productId)).not.toContain('blue-spruce-potted')
    expect(products.map((product) => product.productId)).toContain('noble-fir-8')
  })

  it('returns a not-found response for an unknown product', async () => {
    const response = await handleApiRequest({ method: 'GET', path: '/products/does-not-exist' }, makeRepositories())
    expect(response.statusCode).toBe(404)
    expect(JSON.parse(response.body)).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('prices and persists the order from catalog data', async () => {
    const repositories = makeRepositories()
    const request = {
      items: [{ productId: 'fraser-fir-6', quantity: 2 }],
      idempotencyKey: 'checkout-price-test',
      merchandiseSubtotalCents: 1,
    }
    const first = await placeOrder('customer-1', request, repositories)
    const replay = await placeOrder('customer-1', request, repositories)

    expect(first.orderId).toBe(replay.orderId)
    expect(first.items[0]?.unitPriceCents).toBe(8900)
    expect(first.merchandiseSubtotalCents).toBe(17800)
    expect((repositories.orders as InMemoryOrderRepository).size).toBe(1)
    expect((await repositories.products.get('fraser-fir-6'))?.availableQuantity).toBe(12)
  })

  it('does not create an order when inventory is insufficient', async () => {
    const repositories = makeRepositories()
    await expect(
      placeOrder(
        'customer-1',
        { items: [{ productId: 'noble-fir-8', quantity: 4 }], idempotencyKey: 'short-stock' },
        repositories,
      ),
    ).rejects.toBeInstanceOf(InsufficientInventoryError)
    expect((repositories.orders as InMemoryOrderRepository).size).toBe(0)
    expect((await repositories.products.get('noble-fir-8'))?.availableQuantity).toBe(3)
  })

  it('rejects unknown products before reserving inventory', async () => {
    const repositories = makeRepositories()
    await expect(
      placeOrder(
        'customer-1',
        { items: [{ productId: 'missing-tree', quantity: 1 }], idempotencyKey: 'missing-product' },
        repositories,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect((repositories.orders as InMemoryOrderRepository).size).toBe(0)
  })
})

describe('HTTP handler', () => {
  it('returns a frontend-compatible order response', async () => {
    const response = await handleApiRequest(
      {
        method: 'POST',
        path: '/orders',
        body: { items: [{ productId: 'tabletop-fraser-2', quantity: 1 }], idempotencyKey: 'handler-order' },
        authorization: 'Bearer mock-id-token.demo-customer',
      },
      makeRepositories(),
    )
    expect(response.statusCode).toBe(201)
    expect(JSON.parse(response.body)).toMatchObject({
      status: 'PLACED',
      idempotencyKey: 'handler-order',
      merchandiseSubtotal: 3400,
    })
  })

  it('maps invalid JSON-shaped input to a validation error', async () => {
    const response = await handleApiRequest(
      {
        method: 'POST',
        path: '/orders',
        body: { items: 'wrong' },
        authorization: 'Bearer mock-id-token.demo-customer',
      },
      makeRepositories(),
    )
    expect(response.statusCode).toBe(400)
    expect(JSON.parse(response.body)).toMatchObject({ code: 'VALIDATION_ERROR' })
  })
})
