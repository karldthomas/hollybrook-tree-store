/**
 * Browser cart adapter. It selects sessionStorage-backed mock state locally or
 * authenticated API Gateway calls in the deployed frontend.
 */
import { isMockApi } from '@/lib/config'
import { ApiError, apiRequest, wait } from '@/lib/api/http'
import { mockCartTable } from '@/lib/mock/backend'
import type { AuthSession, Cart, CartItem } from '@/lib/types'

function requireSession(session: AuthSession | null): AuthSession {
  if (!session) throw new ApiError('UNAUTHORIZED', 'Sign in to save your cart.')
  return session
}

/** GET /me/cart — the customer is resolved from the token, never from a parameter. */
export async function getCart(session: AuthSession | null): Promise<Cart> {
  const active = requireSession(session)
  if (isMockApi) {
    await wait(200)
    return mockCartTable.get(active.sub) ?? { items: [], updatedAt: new Date().toISOString() }
  }
  return apiRequest<Cart>('/me/cart', { token: active.idToken })
}

/** PUT /me/cart — replaces the authenticated customer's cart. */
export async function saveCart(session: AuthSession | null, items: CartItem[]): Promise<Cart> {
  const active = requireSession(session)
  if (isMockApi) {
    await wait(200)
    const cart: Cart = { items, updatedAt: new Date().toISOString() }
    mockCartTable.put(active.sub, cart)
    return cart
  }
  return apiRequest<Cart>('/me/cart', {
    method: 'PUT',
    token: active.idToken,
    body: { items: items.map(({ productId, quantity }) => ({ productId, quantity })) },
  })
}
