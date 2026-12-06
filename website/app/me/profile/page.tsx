/** Authenticated profile page backed by the customer profile adapter. */
import type { Metadata } from 'next'
import { ProfileView } from '@/components/profile/profile-view'

export const metadata: Metadata = { title: 'My Profile' }

export default function ProfilePage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-4xl font-semibold">My Profile</h1>
      <ProfileView />
    </div>
  )
}
