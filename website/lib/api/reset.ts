/** Client for the demo-only reset route; production-style customer and asset data are outside its scope. */
import { isMockApi } from '@/lib/config'
import { ApiError, apiRequest } from '@/lib/api/http'
import type { AuthSession } from '@/lib/types'

export interface ResetSummary {
  mode: 'dynamodb' | 'memory'
  deleted: {
    customers: number
    inventory: number
    orders: number
  }
  seededProducts: number
  purgedQueues: number
}

export async function resetDemoData(session: AuthSession | null): Promise<ResetSummary> {
  if (!session) throw new ApiError('UNAUTHORIZED', 'Sign in to reset the demo.')

  if (isMockApi) {
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith('hollybrook-mock:')) window.sessionStorage.removeItem(key)
    }
    return {
      mode: 'memory',
      deleted: { customers: 0, inventory: 0, orders: 0 },
      seededProducts: 8,
      purgedQueues: 0,
    }
  }

  return apiRequest<ResetSummary>('/reset', {
    method: 'POST',
    token: session.idToken,
    body: { confirmation: 'RESET' },
  })
}
