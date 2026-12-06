'use client'

/** Authenticates a staff-provisioned Cognito user and completes first-login challenges. */
import { useState } from 'react'
import { AlertCircle, Info } from 'lucide-react'
import { useAuth } from '@/components/providers/auth-provider'
import { useCart } from '@/components/providers/cart-provider'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { NewPasswordRequiredError } from '@/lib/auth/cognito-adapter'
import { isMockAuth } from '@/lib/config'

export function LoginForm({ onSuccess }: { onSuccess?: () => void }) {
  const { signIn, completeNewPassword } = useAuth()
  const { mergeGuestItemsInto } = useCart()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [challenge, setChallenge] = useState<{ username: string; session: string } | null>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setPending(true)
    try {
      const session = challenge
        ? await completeNewPassword(challenge.username, password, challenge.session)
        : await signIn(username, password)
      await mergeGuestItemsInto(session)
      setPassword('')
      setChallenge(null)
      onSuccess?.()
    } catch (caught) {
      if (caught instanceof NewPasswordRequiredError) {
        setChallenge({ username: caught.username, session: caught.challengeSession })
        setPassword('')
      }
      setError(caught instanceof Error ? caught.message : 'Sign-in failed. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Alert className="border-secondary bg-secondary/60">
        <Info aria-hidden="true" />
        <AlertDescription className="text-secondary-foreground">
          {challenge
            ? 'This staff-created account needs a new password before first use.'
            : 'Demo credentials are provided by the retailer. Accounts are created by Hollybrook staff — there is no public sign-up.'}
          {isMockAuth && ' (Mock sign-in: any username and a password of 8+ characters.)'}
        </AlertDescription>
      </Alert>

      <div className="flex flex-col gap-2">
        <Label htmlFor="login-username">Username</Label>
        <Input
          id="login-username"
          name="username"
          autoComplete="username"
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          aria-invalid={Boolean(error) || undefined}
          className="h-10"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="login-password">{challenge ? 'New password' : 'Password'}</Label>
        <Input
          id="login-password"
          name="password"
          type="password"
          autoComplete={challenge ? 'new-password' : 'current-password'}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? 'login-error' : undefined}
          className="h-10"
        />
      </div>

      {error && (
        <Alert variant="destructive" id="login-error" aria-live="assertive">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" disabled={pending} className="h-10">
        {pending && <Spinner aria-hidden="true" />}
        {pending ? (challenge ? 'Saving password…' : 'Signing in…') : challenge ? 'Set password' : 'Sign in'}
      </Button>
    </form>
  )
}
