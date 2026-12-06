/** Local Next.js health adapter; deployed traffic uses the API Gateway health route. */
import { handleApiRequest } from '@/backend/handler'

export const runtime = 'nodejs'

export async function GET() {
  const result = await handleApiRequest({ method: 'GET', path: '/health' })
  return new Response(result.body, { status: result.statusCode, headers: result.headers })
}
