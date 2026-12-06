import type { Cart, CustomerProfile, Order } from '@/lib/types'

/**
 * Stand-in for the DynamoDB tables that sit behind API Gateway/Lambda.
 * Records are keyed by the Cognito `sub`, mirroring how the real Lambdas
 * derive the customer from the authorizer context rather than from the request body.
 * sessionStorage keeps demo data across reloads within a tab; it is never used once
 * NEXT_PUBLIC_API_BASE_URL is set.
 */

const STORE_PREFIX = 'hollybrook-mock'

function read<T>(table: string, sub: string): T | null {
  if (typeof window === 'undefined') return null
  const raw = window.sessionStorage.getItem(`${STORE_PREFIX}:${table}:${sub}`)
  return raw ? (JSON.parse(raw) as T) : null
}

function write<T>(table: string, sub: string, value: T) {
  if (typeof window === 'undefined') return
  window.sessionStorage.setItem(`${STORE_PREFIX}:${table}:${sub}`, JSON.stringify(value))
}

export const mockCartTable = {
  get: (sub: string) => read<Cart>('cart', sub),
  put: (sub: string, cart: Cart) => write('cart', sub, cart),
}

export const mockProfileTable = {
  get: (sub: string) => read<CustomerProfile>('profile', sub),
  put: (sub: string, profile: CustomerProfile) => write('profile', sub, profile),
}

export const mockOrderTable = {
  get: (sub: string, idempotencyKey: string) => read<Order>('order', `${sub}:${idempotencyKey}`),
  put: (sub: string, idempotencyKey: string, order: Order) => write('order', `${sub}:${idempotencyKey}`, order),
}

/**
 * Inventory as the Order Lambda sees it at order time. It can lag the catalog
 * when other customers hold reservations — Noble Fir is deliberately lower here
 * so the insufficient-inventory path can be demoed by ordering 2 or more.
 */
export const mockLiveInventory: Record<string, number> = {
  'noble-fir-8': 1,
}

function readInventory() {
  const stored = read<Record<string, number>>('inventory', 'global') ?? {}
  return { ...mockLiveInventory, ...stored }
}

function writeInventory(inventory: Record<string, number>) {
  write('inventory', 'global', inventory)
}

/**
 * The browser mock uses the same check-before-mutate behavior as the order
 * service. The initial Noble Fir override keeps the insufficient-inventory
 * scenario deterministic for local demos.
 */
export const mockInventoryTable = {
  getAvailable(productId: string, catalogQuantity: number) {
    return readInventory()[productId] ?? catalogQuantity
  },
  reserve(lines: Array<{ productId: string; quantity: number }>, catalogQuantities: Record<string, number>) {
    const inventory = readInventory()
    const shortages: Array<{ productId: string; available: number }> = []

    for (const line of lines) {
      const available = inventory[line.productId] ?? catalogQuantities[line.productId] ?? 0
      if (line.quantity > available) shortages.push({ productId: line.productId, available })
    }

    if (shortages.length > 0) return { shortages, reserved: false }

    for (const line of lines) {
      const available = inventory[line.productId] ?? catalogQuantities[line.productId] ?? 0
      inventory[line.productId] = available - line.quantity
    }
    writeInventory(inventory)
    return { shortages: [], reserved: true }
  },
}
