/** Customer profile adapter for Cognito-authenticated API calls or local mock state. */
import { isMockApi } from '@/lib/config'
import { ApiError, apiRequest, wait } from '@/lib/api/http'
import { mockProfileTable } from '@/lib/mock/backend'
import type { AuthSession, CustomerProfile, ProfileUpdateInput } from '@/lib/types'

const PHONE_PATTERN = /^\+?[1-9]\d{9,14}$/

export function validateProfile(input: ProfileUpdateInput): Record<string, string> {
  const errors: Record<string, string> = {}
  const name = input.displayName.trim()
  if (name.length < 2) errors.displayName = 'Enter a display name of at least 2 characters.'
  else if (name.length > 60) errors.displayName = 'Display name must be 60 characters or fewer.'

  const phone = input.phoneNumber.replace(/[\s().-]/g, '')
  if (phone && !PHONE_PATTERN.test(phone)) {
    errors.phoneNumber = 'Enter a phone number with area code, e.g. +1 555 010 2030.'
  }
  if (input.contactPreferences.orderUpdatesBySms && !phone) {
    errors.phoneNumber = 'Add a phone number to receive text updates.'
  }
  return errors
}

function defaultProfile(session: AuthSession): CustomerProfile {
  return {
    displayName: session.email || session.username,
    email: session.email,
    phoneNumber: '',
    contactPreferences: { orderUpdatesByEmail: true, orderUpdatesBySms: false, seasonalNews: false },
  }
}

/** GET /me/profile */
export async function getProfile(session: AuthSession): Promise<CustomerProfile> {
  if (isMockApi) {
    await wait(400)
    return mockProfileTable.get(session.sub) ?? defaultProfile(session)
  }
  return apiRequest<CustomerProfile>('/me/profile', { token: session.idToken })
}

/** PATCH /me/profile — only the signed-in customer's own profile can be updated. */
export async function updateProfile(
  session: AuthSession | null,
  input: ProfileUpdateInput,
): Promise<CustomerProfile> {
  if (!session) throw new ApiError('UNAUTHORIZED', 'Your session has ended. Sign in again to save.')

  const fieldErrors = validateProfile(input)
  if (Object.keys(fieldErrors).length > 0) {
    throw new ApiError('VALIDATION_ERROR', 'Please fix the highlighted fields.', { fieldErrors })
  }

  const payload: ProfileUpdateInput = {
    displayName: input.displayName.trim(),
    phoneNumber: input.phoneNumber.trim(),
    contactPreferences: input.contactPreferences,
  }

  if (!isMockApi) {
    return apiRequest<CustomerProfile>('/me/profile', {
      method: 'PATCH',
      token: session.idToken,
      body: payload,
    })
  }

  await wait(800)
  const existing = mockProfileTable.get(session.sub) ?? defaultProfile(session)
  const updated: CustomerProfile = { ...existing, ...payload }
  mockProfileTable.put(session.sub, updated)
  return updated
}
