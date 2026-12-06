/** Local Next.js adapter for public catalog requests. */
import { handleApiRequest } from '@/backend/handler'

export const runtime = 'nodejs'

export async function GET() {
  const result = await handleApiRequest({ method: 'GET', path: '/products' })
  return new Response(result.body, { status: result.statusCode, headers: result.headers })
}

export async function OPTIONS() {
  const result = await handleApiRequest({ method: 'OPTIONS', path: '/products' })
  return new Response(result.body, { status: result.statusCode, headers: result.headers })
}
