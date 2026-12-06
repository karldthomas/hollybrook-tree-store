/** Local Next.js adapter for customer profile reads and updates. */
import { handleApiRequest } from '@/backend/handler'

export const runtime = 'nodejs'

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type,authorization',
  'Access-Control-Allow-Methods': 'GET,PATCH,OPTIONS',
}

async function dispatch(request: Request, method: 'GET' | 'PATCH') {
  const body = method === 'PATCH' ? await request.json().catch(() => undefined) : undefined
  const result = await handleApiRequest({
    method,
    path: '/me/profile',
    body,
    authorization: request.headers.get('authorization'),
  })
  return new Response(result.body, { status: result.statusCode, headers: result.headers })
}

export async function GET(request: Request) {
  return dispatch(request, 'GET')
}

export async function PATCH(request: Request) {
  return dispatch(request, 'PATCH')
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers })
}
