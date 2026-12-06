/** Local Next.js adapter for the authenticated cart routes handled by the shared backend router. */
import { handleApiRequest } from '@/backend/handler'

export const runtime = 'nodejs'

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type,authorization',
  'Access-Control-Allow-Methods': 'GET,PUT,OPTIONS',
}

async function dispatch(request: Request, method: 'GET' | 'PUT') {
  const body = method === 'PUT' ? await request.json().catch(() => undefined) : undefined
  const result = await handleApiRequest({
    method,
    path: '/me/cart',
    body,
    authorization: request.headers.get('authorization'),
  })
  return new Response(result.body, { status: result.statusCode, headers: result.headers })
}

export async function GET(request: Request) {
  return dispatch(request, 'GET')
}

export async function PUT(request: Request) {
  return dispatch(request, 'PUT')
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers })
}
