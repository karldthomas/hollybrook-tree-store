/** Demo-only maintenance page; backend authorization still controls the reset operation. */
import type { Metadata } from 'next'
import { ResetView } from '@/components/reset/reset-view'

export const metadata: Metadata = {
  title: 'Demo Reset',
  robots: { index: false, follow: false },
}

export default function ResetPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-4xl font-semibold">Demo maintenance</h1>
      <ResetView />
    </div>
  )
}
