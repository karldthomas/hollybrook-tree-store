/** Local Next.js adapter for a public product detail request. */
import { handleApiRequest } from '@/backend/handler'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params
  const result = await handleApiRequest({ method: 'GET', path: `/products/${encodeURIComponent(productId)}` })
  return new Response(result.body, { status: result.statusCode, headers: result.headers })
}
