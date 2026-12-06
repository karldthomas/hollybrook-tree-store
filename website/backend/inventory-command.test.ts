import { describe, expect, it } from 'vitest'
import { executeInventoryCommand } from './inventory-command'
import {
  InMemoryProductRepository,
  InMemoryReservationRepository,
} from './repositories'
import { products as seedProducts } from '@/lib/mock/products'
import { toProductRecord } from './types'

describe('inventory command boundary', () => {
  it('reserves and releases through the inventory-owned repository seam', async () => {
    const products = new InMemoryProductRepository(seedProducts.map(toProductRecord))
    const reservations = new InMemoryReservationRepository()
    const reservation = {
      reservationId: 'RSV-command',
      orderId: 'ORD-command',
      customerId: 'customer-command',
      lines: [{ productId: 'fraser-fir-6', quantity: 1 }],
      state: 'RESERVED' as const,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
    }

    await expect(executeInventoryCommand({ operation: 'reserve', reservation }, { products, reservations })).resolves.toMatchObject({ ok: true })
    expect((await products.get('fraser-fir-6'))?.availableQuantity).toBe(13)
    await expect(executeInventoryCommand({ operation: 'release', reservationId: reservation.reservationId }, { products, reservations })).resolves.toEqual({ ok: true })
    await expect(executeInventoryCommand({ operation: 'release', reservationId: reservation.reservationId }, { products, reservations })).resolves.toEqual({ ok: true })
    expect((await products.get('fraser-fir-6'))?.availableQuantity).toBe(14)
  })
})
