/** Local Next.js adapter for checkout; the deployed storefront calls API Gateway directly. */
import { handleApiRequest } from '@/backend/handler'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    body = undefined
  }
  const result = await handleApiRequest({
    method: 'POST',
    path: '/orders',
    body,
    authorization: request.headers.get('authorization'),
  })
  return new Response(result.body, { status: result.statusCode, headers: result.headers })
}

export async function OPTIONS() {
  const result = await handleApiRequest({ method: 'OPTIONS', path: '/orders' })
  return new Response(result.body, { status: result.statusCode, headers: result.headers })
}
