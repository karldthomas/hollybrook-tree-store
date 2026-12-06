'use client'

/** Reusable protected-content prompt that opens the shared login dialog. */
import { Lock } from 'lucide-react'
import { useLoginDialog } from '@/components/auth/login-dialog'
import { Button } from '@/components/ui/button'

export function SignInRequired({ title, description }: { title: string; description: string }) {
  const { openLogin } = useLoginDialog()
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed bg-card px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
        <Lock aria-hidden="true" className="size-5" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="max-w-sm text-sm leading-relaxed text-pretty text-muted-foreground">{description}</p>
      </div>
      <Button className="h-10 px-5" onClick={() => openLogin()}>
        Sign in
      </Button>
    </div>
  )
}
