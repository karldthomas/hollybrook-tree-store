'use client'

/** Composes browser auth, cart persistence, and login-dialog state for the storefront. */
import { AuthProvider } from '@/components/providers/auth-provider'
import { CartProvider } from '@/components/providers/cart-provider'
import { LoginDialogProvider } from '@/components/auth/login-dialog'

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <CartProvider>
        <LoginDialogProvider>{children}</LoginDialogProvider>
      </CartProvider>
    </AuthProvider>
  )
}
