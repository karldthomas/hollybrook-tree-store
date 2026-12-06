/**
 * Repository and service contracts for the Customer, Inventory, Order, and
 * Reservation domains, plus in-memory implementations used by local mode and
 * unit tests.
 */
import { InsufficientInventoryError, OrderConflictError } from './errors'
import type {
  CustomerCartRecord,
  CustomerProfileRecord,
  OrderLineRecord,
  ProductRecord,
  ReservationRecord,
  StoredOrder,
} from './types'

export interface ProductRepository {
  listAvailable(): Promise<ProductRecord[]>
  get(productId: string): Promise<ProductRecord | null>
  reserve(lines: OrderLineRecord[]): Promise<void>
  release(lines: OrderLineRecord[]): Promise<void>
}

export interface OrderRepository {
  findByIdempotencyKey(customerId: string, idempotencyKey: string): Promise<StoredOrder | null>
  create(order: StoredOrder): Promise<void>
  markEventPublished(orderId: string, customerId: string): Promise<void>
}

export interface CustomerRepository {
  getCart(customerId: string): Promise<CustomerCartRecord | null>
  putCart(cart: CustomerCartRecord): Promise<void>
  getProfile(customerId: string): Promise<CustomerProfileRecord | null>
  createProfile(profile: CustomerProfileRecord): Promise<void>
  updateProfile(profile: CustomerProfileRecord): Promise<void>
}

export interface ReservationRepository {
  create(reservation: ReservationRecord): Promise<void>
  get(reservationId: string): Promise<ReservationRecord | null>
  finalize(reservationId: string): Promise<ReservationRecord | null>
  release(reservationId: string): Promise<ReservationRecord | null>
}

export interface InventoryCommandService {
  reserve(reservation: ReservationRecord): Promise<ReservationRecord>
  release(reservationId: string): Promise<void>
}

export interface OrderEventPublisher {
  publish(order: StoredOrder): Promise<void>
}

export interface BackendRepositories {
  products: ProductRepository
  orders: OrderRepository
  customers: CustomerRepository
  reservations: ReservationRepository
  events: OrderEventPublisher
  /** The real order Lambda uses the Inventory Lambda; local mode falls back to repositories. */
  inventoryCommands?: InventoryCommandService
}

function cloneProduct(product: ProductRecord): ProductRecord {
  return { ...product }
}

function cloneOrder(order: StoredOrder): StoredOrder {
  return { ...order, items: order.items.map((line) => ({ ...line })) }
}

function cloneCart(cart: CustomerCartRecord): CustomerCartRecord {
  return { ...cart, items: cart.items.map((item) => ({ ...item })) }
}

function cloneProfile(profile: CustomerProfileRecord): CustomerProfileRecord {
  return {
    ...profile,
    profile: {
      ...profile.profile,
      contactPreferences: { ...profile.profile.contactPreferences },
    },
  }
}

function cloneReservation(reservation: ReservationRecord): ReservationRecord {
  return { ...reservation, lines: reservation.lines.map((line) => ({ ...line })) }
}

function nextReservationState(availableQuantity: number): ProductRecord['reservationState'] {
  if (availableQuantity <= 0) return 'SOLD_OUT'
  if (availableQuantity <= 3) return 'LOW_STOCK'
  return 'AVAILABLE'
}

/** In-memory repository used by tests and by the local Lambda-compatible runtime. */
export class InMemoryProductRepository implements ProductRepository {
  private readonly records: Map<string, ProductRecord>

  constructor(products: ProductRecord[]) {
    this.records = new Map(products.map((product) => [product.productId, cloneProduct(product)]))
  }

  async listAvailable() {
    return [...this.records.values()]
      .filter(
        (product) =>
          product.availableQuantity > 0 &&
          product.reservationState !== 'RESERVED' &&
          product.reservationState !== 'SOLD_OUT',
      )
      .map(cloneProduct)
  }

  async get(productId: string) {
    const product = this.records.get(productId)
    return product ? cloneProduct(product) : null
  }

  async reserve(lines: OrderLineRecord[]) {
    const shortages: NonNullable<ConstructorParameters<typeof InsufficientInventoryError>[0]> = []
    const products = lines.map((line) => this.records.get(line.productId))

    lines.forEach((line, index) => {
      const product = products[index]
      const available = product?.availableQuantity ?? 0
      if (!product || line.quantity > available || product.reservationState === 'RESERVED' || product.reservationState === 'SOLD_OUT') {
        shortages.push({ productId: line.productId, name: product?.name ?? 'Tree', requested: line.quantity, available })
      }
    })

    if (shortages.length > 0) throw new InsufficientInventoryError(shortages)

    lines.forEach((line) => {
      const product = this.records.get(line.productId)
      if (!product) return
      product.availableQuantity -= line.quantity
      product.reservationState = nextReservationState(product.availableQuantity)
    })
  }

  async release(lines: OrderLineRecord[]) {
    for (const line of lines) {
      const product = this.records.get(line.productId)
      if (!product) continue
      product.availableQuantity += line.quantity
      product.reservationState = nextReservationState(product.availableQuantity)
    }
  }
}

export class InMemoryOrderRepository implements OrderRepository {
  private readonly orders = new Map<string, StoredOrder>()

  async findByIdempotencyKey(customerId: string, idempotencyKey: string) {
    const order = this.orders.get(`${customerId}:${idempotencyKey}`)
    return order ? cloneOrder(order) : null
  }

  async create(order: StoredOrder) {
    const key = `${order.customerId}:${order.idempotencyKey}`
    if (this.orders.has(key)) throw new OrderConflictError()
    this.orders.set(key, cloneOrder(order))
  }

  async markEventPublished(orderId: string, customerId: string) {
    const order = [...this.orders.values()].find((candidate) => candidate.customerId === customerId && candidate.orderId === orderId)
    if (order) order.eventStatus = 'PUBLISHED'
  }

  get size() {
    return this.orders.size
  }
}

export class InMemoryCustomerRepository implements CustomerRepository {
  private readonly carts = new Map<string, CustomerCartRecord>()
  private readonly profiles = new Map<string, CustomerProfileRecord>()

  async getCart(customerId: string) {
    const cart = this.carts.get(customerId)
    return cart ? cloneCart(cart) : null
  }

  async putCart(cart: CustomerCartRecord) {
    this.carts.set(cart.customerId, cloneCart(cart))
  }

  async getProfile(customerId: string) {
    const profile = this.profiles.get(customerId)
    return profile ? cloneProfile(profile) : null
  }

  async createProfile(profile: CustomerProfileRecord) {
    if (this.profiles.has(profile.customerId)) throw new Error('PROFILE_EXISTS')
    this.profiles.set(profile.customerId, cloneProfile(profile))
  }

  async updateProfile(profile: CustomerProfileRecord) {
    this.profiles.set(profile.customerId, cloneProfile(profile))
  }
}

export class InMemoryReservationRepository implements ReservationRepository {
  private readonly reservations = new Map<string, ReservationRecord>()

  async create(reservation: ReservationRecord) {
    if (this.reservations.has(reservation.reservationId)) throw new Error('RESERVATION_EXISTS')
    this.reservations.set(reservation.reservationId, cloneReservation(reservation))
  }

  async get(reservationId: string) {
    const reservation = this.reservations.get(reservationId)
    return reservation ? cloneReservation(reservation) : null
  }

  async finalize(reservationId: string) {
    const reservation = this.reservations.get(reservationId)
    if (!reservation) return null
    if (reservation.state === 'RESERVED') reservation.state = 'COMMITTED'
    return cloneReservation(reservation)
  }

  async release(reservationId: string) {
    const reservation = this.reservations.get(reservationId)
    if (!reservation) return null
    if (reservation.state === 'RESERVED') reservation.state = 'RELEASED'
    return cloneReservation(reservation)
  }
}

export class InMemoryOrderEventPublisher implements OrderEventPublisher {
  readonly publishedOrderIds: string[] = []

  async publish(order: StoredOrder) {
    if (!this.publishedOrderIds.includes(order.orderId)) this.publishedOrderIds.push(order.orderId)
  }
}
