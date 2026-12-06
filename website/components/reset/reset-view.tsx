'use client'

/** Demo reset control; the backend group check remains the security boundary. */
import { useState } from 'react'
import { AlertCircle, CheckCircle2, TriangleAlert } from 'lucide-react'
import { SignInRequired } from '@/components/auth/sign-in-required'
import { useAuth } from '@/components/providers/auth-provider'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { resetDemoData } from '@/lib/api/reset'
import type { ResetSummary } from '@/lib/api/reset'

export function ResetView() {
  const { session, status } = useAuth()
  const [confirmation, setConfirmation] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ResetSummary | null>(null)

  if (status === 'loading') return <Skeleton aria-label="Loading reset access" className="h-96 w-full" />

  if (!session) {
    return (
      <SignInRequired
        title="Sign in to access the demo reset"
        description="This maintenance page is available only to an authorized demo operator."
      />
    )
  }

  async function handleReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setResult(null)
    setPending(true)
    try {
      setResult(await resetDemoData(session))
      setConfirmation('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The demo reset failed. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="flex flex-col gap-6 rounded-xl border border-destructive/40 bg-card p-5 sm:p-7">
      <div className="flex items-start gap-3">
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">Reset demo data</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            This clears customer profiles, carts, orders, reservations, and inventory records, then restores the seed catalog.
            Cognito accounts and website assets are not removed.
          </p>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {result && (
        <Alert>
          <CheckCircle2 aria-hidden="true" />
          <AlertTitle>Demo reset complete</AlertTitle>
          <AlertDescription>
            Removed {result.deleted.orders} orders, {result.deleted.customers} customer records, and {result.deleted.inventory} inventory records;
            restored {result.seededProducts} products and purged {result.purgedQueues} event queues.
          </AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleReset} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="reset-confirmation">Type RESET to continue</Label>
          <Input
            id="reset-confirmation"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            autoComplete="off"
            className="h-10 max-w-xs"
          />
        </div>
        <Button type="submit" variant="destructive" className="h-10 w-fit" disabled={confirmation !== 'RESET' || pending}>
          {pending && <Spinner aria-hidden="true" />}
          {pending ? 'Resetting…' : 'Reset all demo data'}
        </Button>
      </form>
    </section>
  )
}
