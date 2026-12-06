/**
 * Browser Cognito adapter. It signs in operator-provisioned users, handles the
 * first-login password challenge, and exposes the JWT session used by API calls.
 */
import { appConfig, isMockAuth } from '@/lib/config'
import { wait } from '@/lib/api/http'
import type { AuthSession } from '@/lib/types'

type CognitoErrorCode =
  | 'NotAuthorizedException'
  | 'UserNotFoundException'
  | 'InvalidParameterException'
  | 'PasswordResetRequiredException'
  | 'NEW_PASSWORD_REQUIRED'
  | 'Unknown'

interface CognitoAuthenticationResult {
  AccessToken?: string
  IdToken?: string
  RefreshToken?: string
  ExpiresIn?: number
}

interface CognitoAuthResponse {
  AuthenticationResult?: CognitoAuthenticationResult
  ChallengeName?: string
  Session?: string
}

export class AuthError extends Error {
  constructor(public code: CognitoErrorCode, message: string) {
    super(message)
    this.name = 'AuthError'
  }
}

export class NewPasswordRequiredError extends AuthError {
  constructor(
    message: string,
    public readonly username: string,
    public readonly challengeSession: string,
  ) {
    super('NEW_PASSWORD_REQUIRED', message)
    this.name = 'NewPasswordRequiredError'
  }
}

const SESSION_KEY = 'hollybrook-auth-session'
const MOCK_SESSION_TTL_MS = 60 * 60 * 1000

async function deriveMockSub(username: string) {
  const bytes = new TextEncoder().encode(`hollybrook:${username.toLowerCase()}`)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

function cognitoEndpoint() {
  return `https://cognito-idp.${appConfig.cognito.region}.amazonaws.com/`
}

function mapCognitoError(code: string | undefined, message: string | undefined) {
  const known: CognitoErrorCode[] = [
    'NotAuthorizedException',
    'UserNotFoundException',
    'InvalidParameterException',
    'PasswordResetRequiredException',
  ]
  const mapped = known.includes(code as CognitoErrorCode) ? (code as CognitoErrorCode) : 'Unknown'
  return new AuthError(mapped, message ?? 'Cognito sign-in failed. Please try again.')
}

async function cognitoRequest(target: 'InitiateAuth' | 'RespondToAuthChallenge', body: Record<string, unknown>) {
  let response: Response
  try {
    response = await fetch(cognitoEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new AuthError('Unknown', 'We could not reach the sign-in service. Check your connection and try again.')
  }

  const payload = (await response.json().catch(() => ({}))) as CognitoAuthResponse & {
    __type?: string
    message?: string
  }
  if (!response.ok) throw mapCognitoError(payload.__type?.split('#').pop(), payload.message)
  return payload
}

function decodeJwtPayload(token: string) {
  try {
    const encoded = token.split('.')[1]
    if (!encoded) return {} as Record<string, unknown>
    const normalized = encoded.replaceAll('-', '+').replaceAll('_', '/')
    return JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='))) as Record<string, unknown>
  } catch {
    return {} as Record<string, unknown>
  }
}

function sessionFromResult(
  username: string,
  result: CognitoAuthenticationResult | undefined,
  previousRefreshToken?: string,
): AuthSession {
  if (!result?.AccessToken || !result.IdToken) throw new AuthError('Unknown', 'Cognito did not return a complete session.')
  const claims = decodeJwtPayload(result.IdToken)
  const sub = typeof claims.sub === 'string' ? claims.sub : ''
  if (!sub) throw new AuthError('Unknown', 'Cognito did not return a customer subject.')
  const expiresIn = typeof result.ExpiresIn === 'number' ? result.ExpiresIn : 3600
  const email = typeof claims.email === 'string' ? claims.email : username
  return {
    sub,
    username: email,
    email,
    idToken: result.IdToken,
    accessToken: result.AccessToken,
    refreshToken: result.RefreshToken ?? previousRefreshToken,
    expiresAt: Date.now() + Math.max(30, expiresIn - 30) * 1000,
  }
}

function saveSession(session: AuthSession) {
  window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  return session
}

/**
 * Signs in a pre-created Cognito user with USER_PASSWORD_AUTH. The deployment
 * creates the user pool and app client but never creates demo users or stores
 * passwords in the repository.
 */
export async function signIn(username: string, password: string): Promise<AuthSession> {
  const trimmed = username.trim()
  if (!trimmed || !password) throw new AuthError('InvalidParameterException', 'Enter both your username and your password.')

  if (isMockAuth) {
    await wait(700)
    if (password.length < 8) throw new AuthError('NotAuthorizedException', 'Incorrect username or password.')
    const sub = await deriveMockSub(trimmed)
    return saveSession({
      sub,
      username: trimmed,
      email: trimmed.includes('@') ? trimmed : `${trimmed.toLowerCase()}@demo.hollybrook.example`,
      idToken: `mock-id-token.${sub}`,
      accessToken: `mock-access-token.${sub}`,
      expiresAt: Date.now() + MOCK_SESSION_TTL_MS,
    })
  }

  const response = await cognitoRequest('InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: appConfig.cognito.userPoolClientId,
    AuthParameters: { USERNAME: trimmed, PASSWORD: password },
  })
  if (response.ChallengeName === 'NEW_PASSWORD_REQUIRED') {
    throw new NewPasswordRequiredError(
      'This account needs a new password before it can be used.',
      trimmed,
      response.Session ?? '',
    )
  }
  return saveSession(sessionFromResult(trimmed, response.AuthenticationResult))
}

export async function completeNewPassword(
  username: string,
  newPassword: string,
  challengeSession: string,
): Promise<AuthSession> {
  if (newPassword.length < 8) throw new AuthError('InvalidParameterException', 'Use a password of at least eight characters.')
  const response = await cognitoRequest('RespondToAuthChallenge', {
    ClientId: appConfig.cognito.userPoolClientId,
    ChallengeName: 'NEW_PASSWORD_REQUIRED',
    Session: challengeSession,
    ChallengeResponses: { USERNAME: username, NEW_PASSWORD: newPassword },
  })
  return saveSession(sessionFromResult(username, response.AuthenticationResult))
}

async function refreshSession(session: AuthSession) {
  if (!session.refreshToken || isMockAuth) return null
  const response = await cognitoRequest('InitiateAuth', {
    AuthFlow: 'REFRESH_TOKEN_AUTH',
    ClientId: appConfig.cognito.userPoolClientId,
    AuthParameters: { REFRESH_TOKEN: session.refreshToken },
  })
  return saveSession(sessionFromResult(session.username, response.AuthenticationResult, session.refreshToken))
}

/** Reads the cached session and refreshes an expired Cognito token when possible. */
export async function getCurrentSession(): Promise<AuthSession | null> {
  if (typeof window === 'undefined') return null
  const raw = window.sessionStorage.getItem(SESSION_KEY)
  if (!raw) return null
  let session: AuthSession
  try {
    session = JSON.parse(raw) as AuthSession
  } catch {
    window.sessionStorage.removeItem(SESSION_KEY)
    return null
  }
  if (session.expiresAt > Date.now()) return session
  try {
    const refreshed = await refreshSession(session)
    if (refreshed) return refreshed
  } catch {
    // A failed refresh is treated as an expired session; the next sign-in is
    // explicit and cannot accidentally reuse a stale token.
  }
  window.sessionStorage.removeItem(SESSION_KEY)
  return null
}

export async function signOut(): Promise<void> {
  window.sessionStorage.removeItem(SESSION_KEY)
}
