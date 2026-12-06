import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleApiRequest } from './handler'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('demo reset endpoint', () => {
  it('does not reveal the route to an ordinary signed-in customer', async () => {
    vi.stubEnv('DEMO_RESET_ENABLED', 'true')
    const response = await handleApiRequest({
      method: 'POST',
      path: '/reset',
      claims: { sub: 'customer-1', 'cognito:groups': '["Customers"]' },
      body: { confirmation: 'RESET' },
    })

    expect(response.statusCode).toBe(404)
  })

  it('resets the local runtime only for the designated demo group', async () => {
    vi.stubEnv('DEMO_RESET_ENABLED', 'true')
    const response = await handleApiRequest({
      method: 'POST',
      path: '/reset',
      claims: { sub: 'demo-operator', 'cognito:groups': '["DemoResetAdmins"]' },
      body: { confirmation: 'RESET' },
    })

    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.body)).toMatchObject({ mode: 'memory', seededProducts: 8 })
  })
})
