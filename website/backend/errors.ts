/**
 * Typed domain errors shared by the API router and service layer so validation,
 * authorization, inventory, and idempotency failures become stable HTTP errors.
 */
export type BackendErrorCode =
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'INSUFFICIENT_INVENTORY'
  | 'CONFLICT'
  | 'UNKNOWN'

export interface BackendErrorDetails {
  fieldErrors?: Record<string, string>
  insufficientItems?: Array<{
    productId: string
    name: string
    requested: number
    available: number
  }>
}

export class BackendError extends Error {
  constructor(
    public code: BackendErrorCode,
    message: string,
    public details: BackendErrorDetails = {},
  ) {
    super(message)
    this.name = 'BackendError'
  }
}

export class InsufficientInventoryError extends BackendError {
  constructor(details: NonNullable<BackendErrorDetails['insufficientItems']>) {
    super('INSUFFICIENT_INVENTORY', 'Some trees no longer have enough stock.', { insufficientItems: details })
    this.name = 'InsufficientInventoryError'
  }
}

export class OrderConflictError extends BackendError {
  constructor() {
    super('CONFLICT', 'An order with this idempotency key is already being created.')
    this.name = 'OrderConflictError'
  }
}
