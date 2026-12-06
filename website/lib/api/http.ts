/** Shared browser HTTP client and public error contract for the API adapters. */
import { appConfig } from '@/lib/config'

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'INSUFFICIENT_INVENTORY'
  | 'NETWORK_ERROR'
  | 'UNKNOWN'

export interface InsufficientInventoryItem {
  productId: string
  name: string
  requested: number
  available: number
}

export interface ApiErrorDetails {
  fieldErrors?: Record<string, string>
  insufficientItems?: InsufficientInventoryItem[]
}

export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
    public details: ApiErrorDetails = {},
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** Cognito ID token. API Gateway's Cognito authorizer resolves the customer `sub` from it. */
  token?: string
  cache?: RequestCache
}

/** Thin wrapper around fetch for API Gateway routes backed by Lambda. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${appConfig.apiBaseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: options.cache,
    })
  } catch {
    throw new ApiError('NETWORK_ERROR', 'We could not reach the store. Check your connection and try again.')
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      code?: ApiErrorCode
      message?: string
      details?: ApiErrorDetails
    }
    const fallbackCode: ApiErrorCode =
      response.status === 401 || response.status === 403
        ? 'UNAUTHORIZED'
        : response.status === 404
          ? 'NOT_FOUND'
          : 'UNKNOWN'
    throw new ApiError(
      payload.code ?? fallbackCode,
      payload.message ?? 'Something went wrong. Please try again.',
      payload.details,
    )
  }

  return (await response.json()) as T
}

export function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
