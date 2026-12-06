/**
 * Shared HTTP application layer for API Gateway Lambda handlers and local
 * Next.js API routes. It extracts Cognito identity, dispatches domain routes,
 * and converts domain errors into the public JSON response contract.
 */
import { BackendError } from './errors'
import { getCustomerCart, getCustomerProfile, replaceCustomerCart, updateCustomerProfile } from './customer-service'
import { placeOrder } from './order-service'
import { resetDemoData } from './reset-service'
import type { BackendRepositories } from './repositories'
import { getRuntimeRepositories } from './runtime'
import { toPublicOrder, toPublicProduct, type CustomerIdentity } from './types'

export interface ApiGatewayHttpEvent {
  version?: string
  rawPath?: string
  headers?: Record<string, string | undefined>
  body?: string | null
  isBase64Encoded?: boolean
  requestContext?: {
    requestId?: string
    http?: { method?: string; path?: string }
    authorizer?: {
      jwt?: { claims?: Record<string, string | undefined> }
      lambda?: Record<string, unknown>
    }
  }
}

export interface ApiResponse {
  statusCode: number
  headers: Record<string, string>
  body: string
}

interface ApiRequest {
  method: string
  path: string
  body?: unknown
  authorization?: string | null
  claims?: Record<string, string | undefined>
  correlationId?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const responseHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type,authorization',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,OPTIONS',
}

function json(statusCode: number, payload: unknown): ApiResponse {
  return { statusCode, headers: responseHeaders, body: JSON.stringify(payload) }
}

function statusForError(error: BackendError) {
  if (error.code === 'NOT_FOUND') return 404
  if (error.code === 'UNAUTHORIZED') return 401
  if (error.code === 'CONFLICT') return 409
  if (error.code === 'INSUFFICIENT_INVENTORY' || error.code === 'VALIDATION_ERROR') return 400
  return 500
}

function errorResponse(error: unknown, correlationId: string) {
  if (error instanceof BackendError) {
    return json(statusForError(error), { code: error.code, message: error.message, details: error.details })
  }
  console.error(JSON.stringify({ level: 'error', message: 'api.request_failed', correlationId }))
  return json(500, { code: 'UNKNOWN', message: 'Something went wrong. Please try again.' })
}

function parseMockCustomerId(authorization: string | null | undefined) {
  const token = authorization?.replace(/^Bearer\s+/i, '')
  return token?.startsWith('mock-id-token.') ? token.slice('mock-id-token.'.length) : undefined
}

function customerIdForRequest(request: ApiRequest) {
  const customerId = request.claims?.sub ?? parseMockCustomerId(request.authorization)
  if (!customerId) throw new BackendError('UNAUTHORIZED', 'Sign in to continue.')
  return customerId
}

function customerIdentityForRequest(request: ApiRequest): CustomerIdentity {
  if (request.claims?.sub) {
    return {
      sub: request.claims.sub,
      username: request.claims.email ?? request.claims['cognito:username'] ?? request.claims.username,
      email: request.claims.email,
    }
  }
  const mockSub = parseMockCustomerId(request.authorization)
  if (mockSub) return { sub: mockSub, username: 'Demo customer', email: `${mockSub.slice(0, 12)}@demo.hollybrook.example` }
  throw new BackendError('UNAUTHORIZED', 'Sign in to continue.')
}

function resetGroups(claims: Record<string, string | undefined> | undefined) {
  const raw = claims?.['cognito:groups']
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((group): group is string => typeof group === 'string')
  } catch {
    // API Gateway may expose a single group or a comma-separated claim as a string.
  }
  return raw
    .split(',')
    .map((group) => group.trim())
    .filter(Boolean)
}

function assertDemoResetAccess(request: ApiRequest) {
  if (process.env.DEMO_RESET_ENABLED !== 'true') {
    throw new BackendError('NOT_FOUND', 'Route not found.')
  }
  const requiredGroup = process.env.DEMO_RESET_ADMIN_GROUP ?? 'DemoResetAdmins'
  if (!request.claims?.sub || !resetGroups(request.claims).includes(requiredGroup)) {
    throw new BackendError('NOT_FOUND', 'Route not found.')
  }
  if (!isRecord(request.body) || request.body.confirmation !== 'RESET') {
    throw new BackendError('VALIDATION_ERROR', 'Type RESET to confirm the demo reset.')
  }
}

export async function handleApiRequest(request: ApiRequest, repositories: BackendRepositories = getRuntimeRepositories()): Promise<ApiResponse> {
  const correlationId = request.correlationId ?? crypto.randomUUID()
  const path = request.path.replace(/\/$/, '') || '/'

  try {
    if (request.method === 'OPTIONS') return { statusCode: 204, headers: responseHeaders, body: '' }

    if (request.method === 'GET' && path === '/health') {
      return json(200, { status: 'ok' })
    }

    if (request.method === 'GET' && path === '/products') {
      const products = await repositories.products.listAvailable()
      return json(200, products.map(toPublicProduct))
    }

    if (request.method === 'GET' && path.startsWith('/products/')) {
      const productId = decodeURIComponent(path.slice('/products/'.length))
      const product = await repositories.products.get(productId)
      if (!product) return json(404, { code: 'NOT_FOUND', message: 'That tree is not listed.' })
      return json(200, toPublicProduct(product))
    }

    if (request.method === 'GET' && path === '/me/cart') {
      const identity = customerIdentityForRequest(request)
      return json(200, await getCustomerCart(identity.sub, repositories))
    }

    if (request.method === 'PUT' && path === '/me/cart') {
      const identity = customerIdentityForRequest(request)
      return json(200, await replaceCustomerCart(identity.sub, request.body, repositories))
    }

    if (request.method === 'GET' && path === '/me/profile') {
      return json(200, await getCustomerProfile(customerIdentityForRequest(request), repositories))
    }

    if (request.method === 'PATCH' && path === '/me/profile') {
      return json(200, await updateCustomerProfile(customerIdentityForRequest(request), request.body, repositories))
    }

    if (request.method === 'POST' && path === '/orders') {
      const order = await placeOrder(customerIdForRequest(request), request.body, repositories, { correlationId })
      return json(201, toPublicOrder(order))
    }

    if (request.method === 'POST' && path === '/reset') {
      assertDemoResetAccess(request)
      return json(200, await resetDemoData())
    }

    return json(404, { code: 'NOT_FOUND', message: 'Route not found.' })
  } catch (error) {
    return errorResponse(error, correlationId)
  }
}

function headerValue(headers: Record<string, string | undefined> | undefined, name: string) {
  const key = Object.keys(headers ?? {}).find((candidate) => candidate.toLowerCase() === name.toLowerCase())
  return key ? headers?.[key] : undefined
}

function parseEventBody(event: ApiGatewayHttpEvent) {
  if (!event.body) return undefined
  const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body
  try {
    return JSON.parse(raw)
  } catch {
    throw new BackendError('VALIDATION_ERROR', 'Request body must be valid JSON.', { fieldErrors: { request: 'Invalid JSON.' } })
  }
}

export async function handler(event: ApiGatewayHttpEvent): Promise<ApiResponse> {
  const claims = event.requestContext?.authorizer?.jwt?.claims
  const correlationId = event.requestContext?.requestId ?? crypto.randomUUID()
  try {
    return await handleApiRequest({
      method: event.requestContext?.http?.method ?? 'GET',
      path: event.rawPath ?? event.requestContext?.http?.path ?? '/',
      body: parseEventBody(event),
      authorization: headerValue(event.headers, 'authorization'),
      claims,
      correlationId,
    })
  } catch (error) {
    return errorResponse(error, correlationId)
  }
}
