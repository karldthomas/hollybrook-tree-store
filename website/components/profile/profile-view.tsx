'use client'

/** Loads the authenticated customer profile and composes the editable profile form. */
import useSWR from 'swr'
import { AlertCircle } from 'lucide-react'
import { SignInRequired } from '@/components/auth/sign-in-required'
import { ProfileForm } from '@/components/profile/profile-form'
import { useAuth } from '@/components/providers/auth-provider'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { getProfile } from '@/lib/api/profile'

export function ProfileView() {
  const { session, status } = useAuth()
  const { data, error, isLoading, mutate } = useSWR(session ? ['profile', session.sub] : null, () =>
    getProfile(session!),
  )

  if (status === 'loading' || (session && isLoading)) {
    return <Skeleton aria-label="Loading profile" className="h-96 w-full" />
  }

  if (!session) {
    return (
      <SignInRequired
        title="Sign in to view your profile"
        description="Your profile holds the contact details we use for pickup reminders."
      />
    )
  }

  if (error || !data) {
    return (
      <Alert variant="destructive">
        <AlertCircle aria-hidden="true" />
        <AlertDescription>We couldn&apos;t load your profile. Refresh the page to try again.</AlertDescription>
      </Alert>
    )
  }

  return <ProfileForm key={session.sub} profile={data} onSaved={(updated) => mutate(updated, { revalidate: false })} />
}
