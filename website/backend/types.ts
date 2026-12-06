/**
 * Backend domain records and conversions between DynamoDB-oriented records and
 * the public storefront types. Prices remain integer cents throughout.
 */
import type { Cart, CartItem, ContactPreferences, CustomerProfile, Order, Product } from '@/lib/types'

export type BackendReservationState = 'AVAILABLE' | 'LOW_STOCK' | 'RESERVED' | 'SOLD_OUT'

/** DynamoDB's catalog representation. Prices are always stored as integer cents. */
export interface ProductRecord {
  productId: string
  name: string
  description: string
  height: string
  priceCents: number
  imageS3Key: string
  availableQuantity: number
  reservationState: BackendReservationState
}

export interface OrderLineRecord {
  productId: string
  name: string
  quantity: number
  unitPriceCents: number
}

export interface StoredOrder {
  customerId: string
  orderId: string
  items: OrderLineRecord[]
  merchandiseSubtotalCents: number
  status: 'PLACED' | 'CANCELLED' | 'FULFILLED'
  idempotencyKey: string
  createdAt: string
  reservationId: string
  eventStatus: 'PENDING' | 'PUBLISHED'
}

export interface CustomerCartRecord extends Cart {
  customerId: string
}

export interface CustomerProfileRecord {
  customerId: string
  profile: CustomerProfile
  updatedAt: string
}

export interface ReservationLineRecord {
  productId: string
  quantity: number
}

export type ReservationState = 'RESERVED' | 'COMMITTED' | 'RELEASED' | 'EXPIRED'

export interface ReservationRecord {
  reservationId: string
  orderId: string
  customerId: string
  lines: ReservationLineRecord[]
  state: ReservationState
  createdAt: string
  expiresAt: string
}

export interface CustomerIdentity {
  sub: string
  username?: string
  email?: string
}

export interface PlaceOrderRequest {
  items: Array<{ productId: string; quantity: number }>
  idempotencyKey: string
}

export function toProductRecord(product: Product): ProductRecord {
  return {
    productId: product.productId,
    name: product.name,
    description: product.description,
    height: product.height,
    priceCents: product.price,
    imageS3Key: product.imageS3Key,
    availableQuantity: product.availableQuantity,
    reservationState: product.reservationState,
  }
}

export function toPublicProduct(product: ProductRecord): Product {
  return {
    productId: product.productId,
    name: product.name,
    description: product.description,
    height: product.height,
    price: product.priceCents,
    imageS3Key: product.imageS3Key,
    availableQuantity: product.availableQuantity,
    reservationState: product.reservationState,
  }
}

export function toPublicOrder(order: StoredOrder): Order {
  return {
    orderId: order.orderId,
    status: order.status,
    idempotencyKey: order.idempotencyKey,
    items: order.items.map((line) => ({
      productId: line.productId,
      name: line.name,
      quantity: line.quantity,
      unitPrice: line.unitPriceCents,
    })),
    merchandiseSubtotal: order.merchandiseSubtotalCents,
    createdAt: order.createdAt,
  }
}
