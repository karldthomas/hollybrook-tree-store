/** Shared browser-facing contracts exchanged by UI components, adapters, and backend conversions. */
export type ReservationState = 'AVAILABLE' | 'LOW_STOCK' | 'RESERVED' | 'SOLD_OUT'

export interface Product {
  productId: string
  name: string
  description: string
  height: string
  /** Price in whole US cents to avoid floating-point rounding. */
  price: number
  /** Object key in the product-images S3 bucket, served through CloudFront. */
  imageS3Key: string
  availableQuantity: number
  reservationState: ReservationState
}

export interface CartItem {
  productId: string
  name: string
  height: string
  /** Unit price in cents, snapshotted when added. The Order Lambda re-prices server-side. */
  price: number
  imageS3Key: string
  quantity: number
  availableQuantity: number
}

export interface Cart {
  items: CartItem[]
  updatedAt: string
}

export interface ContactPreferences {
  orderUpdatesByEmail: boolean
  orderUpdatesBySms: boolean
  seasonalNews: boolean
}

/**
 * The customer is identified by the Cognito `sub` claim on the verified token,
 * so no customer ID is ever part of the client-facing profile shape.
 */
export interface CustomerProfile {
  displayName: string
  email: string
  phoneNumber: string
  contactPreferences: ContactPreferences
}

export type ProfileUpdateInput = Pick<
  CustomerProfile,
  'displayName' | 'phoneNumber' | 'contactPreferences'
>

export type OrderStatus = 'PLACED' | 'CANCELLED' | 'FULFILLED'

export interface OrderLine {
  productId: string
  name: string
  quantity: number
  unitPrice: number
}

export interface Order {
  orderId: string
  status: OrderStatus
  idempotencyKey: string
  items: OrderLine[]
  merchandiseSubtotal: number
  createdAt: string
}

export interface PlaceOrderLine {
  productId: string
  quantity: number
}

export interface AuthSession {
  /** Cognito `sub` — the only customer identity the app uses. */
  sub: string
  username: string
  email: string
  idToken: string
  accessToken: string
  /** Present for real Cognito sessions so the adapter can refresh silently. */
  refreshToken?: string
  expiresAt: number
}
