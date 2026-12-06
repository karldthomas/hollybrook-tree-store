'use client'

/** Provides the shared sign-in dialog opened by protected storefront features. */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { LoginForm } from '@/components/auth/login-form'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

interface OpenLoginOptions {
  reason?: string
  onSuccess?: () => void
}

interface LoginDialogContextValue {
  openLogin: (options?: OpenLoginOptions) => void
}

const LoginDialogContext = createContext<LoginDialogContextValue | null>(null)

export function LoginDialogProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<string | undefined>()
  const onSuccessRef = useRef<(() => void) | undefined>(undefined)

  const openLogin = useCallback((options?: OpenLoginOptions) => {
    setReason(options?.reason)
    onSuccessRef.current = options?.onSuccess
    setOpen(true)
  }, [])

  const value = useMemo(() => ({ openLogin }), [openLogin])

  return (
    <LoginDialogContext.Provider value={value}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">Sign in</DialogTitle>
            <DialogDescription>
              {reason ?? 'Sign in with the customer account provided by Hollybrook Tree Farm.'}
            </DialogDescription>
          </DialogHeader>
          <LoginForm
            onSuccess={() => {
              setOpen(false)
              onSuccessRef.current?.()
            }}
          />
        </DialogContent>
      </Dialog>
    </LoginDialogContext.Provider>
  )
}

export function useLoginDialog() {
  const context = useContext(LoginDialogContext)
  if (!context) throw new Error('useLoginDialog must be used within LoginDialogProvider')
  return context
}
