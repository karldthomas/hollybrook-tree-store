/**
 * Browser checkout adapter. It validates the cart, creates the idempotency key,
 * and selects the mock flow or the authenticated Order API request.
 */
import { MAX_TREES_PER_ORDER, isMockApi } from '@/lib/config'
import { ApiError, apiRequest, wait, type InsufficientInventoryItem } from '@/lib/api/http'
import { mockCartTable, mockInventoryTable, mockOrderTable } from '@/lib/mock/backend'
import { products as mockProducts } from '@/lib/mock/products'
import type { AuthSession, Order, PlaceOrderLine } from '@/lib/types'

export function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `checkout-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

export function validateOrderLines(lines: PlaceOrderLine[]): Record<string, string> {
  const errors: Record<string, string> = {}
  if (lines.length === 0) {
    errors.items = 'Your cart is empty.'
    return errors
  }
  for (const line of lines) {
    if (!line.productId.trim()) {
      errors.items = 'Each order item must identify a tree.'
      continue
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      errors[line.productId] = 'Quantity must be a whole number of at least 1.'
    }
  }
  const total = lines.reduce((sum, line) => sum + line.quantity, 0)
  if (total > MAX_TREES_PER_ORDER) {
    errors.items = `Orders are limited to ${MAX_TREES_PER_ORDER} trees so we can schedule pickup. You have ${total}.`
  }
  return errors
}

/**
 * POST /orders — invokes the Order Lambda. The Lambda owns pricing and inventory
 * reservation; the downstream SNS/SQS seam finalizes the existing reservation.
 * The browser only sends product IDs, quantities, and an idempotency key.
 */
export async function placeOrder(
  session: AuthSession | null,
  lines: PlaceOrderLine[],
  idempotencyKey = createIdempotencyKey(),
): Promise<Order> {
  if (!session) throw new ApiError('UNAUTHORIZED', 'Your session has ended. Sign in again to place the order.')

  const fieldErrors = validateOrderLines(lines)
  if (Object.keys(fieldErrors).length > 0) {
    throw new ApiError('VALIDATION_ERROR', 'Please fix the highlighted issues.', { fieldErrors })
  }

  if (!isMockApi) {
    return apiRequest<Order>('/orders', {
      method: 'POST',
      token: session.idToken,
      body: { items: lines, idempotencyKey },
    })
  }

  await wait(1200)

  const existing = mockOrderTable.get(session.sub, idempotencyKey)
  if (existing) return existing

  const insufficientItems: InsufficientInventoryItem[] = []
  const catalogQuantities = Object.fromEntries(mockProducts.map((product) => [product.productId, product.availableQuantity]))
  const orderLines = lines.map((line) => {
    const product = mockProducts.find((candidate) => candidate.productId === line.productId)
    if (!product) {
      throw new ApiError('VALIDATION_ERROR', 'One of the trees in your cart is no longer listed.', {
        fieldErrors: { [line.productId]: 'This tree is no longer listed.' },
      })
    }
    const available = mockInventoryTable.getAvailable(product.productId, product.availableQuantity)
    if (line.quantity > available) {
      insufficientItems.push({
        productId: product.productId,
        name: product.name,
        requested: line.quantity,
        available,
      })
    }
    return { productId: product.productId, name: product.name, quantity: line.quantity, unitPrice: product.price }
  })

  if (insufficientItems.length > 0) {
    throw new ApiError('INSUFFICIENT_INVENTORY', 'Some trees no longer have enough stock.', {
      insufficientItems,
    })
  }

  const reservation = mockInventoryTable.reserve(lines, catalogQuantities)
  if (!reservation.reserved) {
    throw new ApiError('INSUFFICIENT_INVENTORY', 'Some trees no longer have enough stock.', {
      insufficientItems: reservation.shortages.map((shortage) => {
        const product = mockProducts.find((candidate) => candidate.productId === shortage.productId)
        return {
          productId: shortage.productId,
          name: product?.name ?? 'Tree',
          requested: lines.find((line) => line.productId === shortage.productId)?.quantity ?? 0,
          available: shortage.available,
        }
      }),
    })
  }

  mockCartTable.put(session.sub, { items: [], updatedAt: new Date().toISOString() })

  const order: Order = {
    orderId: `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    status: 'PLACED',
    idempotencyKey,
    items: orderLines,
    merchandiseSubtotal: orderLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
    createdAt: new Date().toISOString(),
  }
  mockOrderTable.put(session.sub, idempotencyKey, order)
  return order
}
