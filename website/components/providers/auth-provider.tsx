'use client'

/** Keeps the Cognito or mock session available to all client components. */
import { createContext, useCallback, useContext, useMemo } from 'react'
import useSWR from 'swr'
import * as cognito from '@/lib/auth/cognito-adapter'
import type { AuthSession } from '@/lib/types'

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

interface AuthContextValue {
  session: AuthSession | null
  status: AuthStatus
  signIn: (username: string, password: string) => Promise<AuthSession>
  completeNewPassword: (username: string, newPassword: string, challengeSession: string) => Promise<AuthSession>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const SESSION_KEY = 'auth-session'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { data, isLoading, mutate } = useSWR(SESSION_KEY, () => cognito.getCurrentSession(), {
    revalidateOnFocus: true,
  })

  const signIn = useCallback(
    async (username: string, password: string) => {
      const session = await cognito.signIn(username, password)
      await mutate(session, { revalidate: false })
      return session
    },
    [mutate],
  )

  const completeNewPassword = useCallback(
    async (username: string, newPassword: string, challengeSession: string) => {
      const session = await cognito.completeNewPassword(username, newPassword, challengeSession)
      await mutate(session, { revalidate: false })
      return session
    },
    [mutate],
  )

  const signOut = useCallback(async () => {
    await cognito.signOut()
    await mutate(null, { revalidate: false })
  }, [mutate])

  const value = useMemo<AuthContextValue>(() => {
    const session = data ?? null
    const status: AuthStatus = isLoading || data === undefined ? 'loading' : session ? 'authenticated' : 'unauthenticated'
    return { session, status, signIn, completeNewPassword, signOut }
  }, [data, isLoading, signIn, completeNewPassword, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
