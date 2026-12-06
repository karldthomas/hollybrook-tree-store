/**
 * Inventory reservation command contract and repository-backed implementation.
 * This is the synchronous inventory boundary used before an order is written.
 */
import { BackendError } from './errors'
import type { InventoryCommandService, ProductRepository, ReservationRepository } from './repositories'
import type { ReservationRecord } from './types'

export type InventoryCommandRequest =
  | { operation: 'reserve'; reservation: ReservationRecord }
  | { operation: 'release'; reservationId: string }

export type InventoryCommandResponse =
  | { ok: true; reservation?: ReservationRecord }
  | { ok: false; error: { code: BackendError['code']; message: string; details: BackendError['details'] } }

/** Repository-backed implementation used by local mode and the Inventory Lambda. */
export class RepositoryInventoryCommandService implements InventoryCommandService {
  constructor(
    private readonly products: ProductRepository,
    private readonly reservations: ReservationRepository,
  ) {}

  async reserve(reservation: ReservationRecord) {
    const existing = await this.reservations.get(reservation.reservationId)
    if (existing) return existing

    const lines = reservation.lines.map((line) => ({
      productId: line.productId,
      name: 'Tree',
      quantity: line.quantity,
      unitPriceCents: 0,
    }))
    await this.products.reserve(lines)
    try {
      await this.reservations.create(reservation)
    } catch (error) {
      await this.products.release(lines)
      const raced = await this.reservations.get(reservation.reservationId)
      if (raced) return raced
      throw error
    }
    return reservation
  }

  async release(reservationId: string) {
    const current = await this.reservations.get(reservationId)
    if (!current || current.state !== 'RESERVED') return
    const released = await this.reservations.release(reservationId)
    if (!released || released.state !== 'RELEASED') return
    const lines = released.lines.map((line) => ({
      productId: line.productId,
      name: 'Tree',
      quantity: line.quantity,
      unitPriceCents: 0,
    }))
    await this.products.release(lines)
  }
}

export async function executeInventoryCommand(
  command: InventoryCommandRequest,
  repositories: { products: ProductRepository; reservations: ReservationRepository },
): Promise<InventoryCommandResponse> {
  try {
    const service = new RepositoryInventoryCommandService(repositories.products, repositories.reservations)
    if (command.operation === 'reserve') return { ok: true, reservation: await service.reserve(command.reservation) }
    await service.release(command.reservationId)
    return { ok: true }
  } catch (error) {
    if (error instanceof BackendError) {
      return { ok: false, error: { code: error.code, message: error.message, details: error.details } }
    }
    throw error
  }
}
