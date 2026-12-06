'use client'

/** Shared navigation that reflects authentication and cart state. */
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LogOut, ShoppingBag, TreePine, UserRound } from 'lucide-react'
import { useLoginDialog } from '@/components/auth/login-dialog'
import { useAuth } from '@/components/providers/auth-provider'
import { useCart } from '@/components/providers/cart-provider'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { AuthSession } from '@/lib/types'
import { cn } from '@/lib/utils'

const navLinks = [
  { href: '/#trees', label: 'Browse Trees', match: '/' },
  { href: '/cart', label: 'My Cart', match: '/cart' },
  { href: '/me/profile', label: 'My Profile', match: '/me/profile' },
]

function sessionDisplayName(session: AuthSession) {
  const identity = session.email || session.username
  const localPart = identity.split('@')[0] ?? identity
  const parts = localPart.split(/[._-]+/).filter(Boolean)
  if (!identity.includes('@') || parts.length === 0) return identity
  return parts.map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`).join(' ')
}

export function SiteHeader() {
  const pathname = usePathname()
  const { session, status, signOut } = useAuth()
  const { itemCount } = useCart()
  const { openLogin } = useLoginDialog()

  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 rounded-md" aria-label="Hollybrook Tree Farm home">
          <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <TreePine aria-hidden="true" className="size-5" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-serif text-lg font-semibold">Hollybrook</span>
            <span className="text-[0.7rem] tracking-[0.18em] text-muted-foreground uppercase">Tree Farm</span>
          </span>
        </Link>

        <div className="flex items-center gap-2 sm:order-last">
          {status === 'loading' ? (
            <Skeleton className="h-9 w-24" />
          ) : session ? (
            <div className="flex items-center gap-2">
              <span className="hidden text-sm text-muted-foreground md:inline">
                Signed in as{' '}
                <span className="font-medium text-foreground" title={session.email}>
                  {sessionDisplayName(session)}
                </span>
              </span>
              <Button variant="ghost" className="h-9" onClick={() => signOut()}>
                <LogOut aria-hidden="true" />
                Sign out
              </Button>
            </div>
          ) : (
            <Button variant="outline" className="h-9" onClick={() => openLogin()}>
              <UserRound aria-hidden="true" />
              Sign in
            </Button>
          )}
        </div>

        <nav aria-label="Main" className="order-last w-full sm:order-none sm:w-auto">
          <ul className="flex items-center gap-1 overflow-x-auto">
            {navLinks.map((link) => {
              const active = pathname === link.match
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                      active && 'bg-muted text-foreground',
                    )}
                  >
                    {link.href === '/cart' && <ShoppingBag aria-hidden="true" className="size-4" />}
                    {link.label}
                    {link.href === '/cart' && itemCount > 0 && (
                      <span className="ml-0.5 rounded-full bg-primary px-1.5 py-0.5 text-[0.7rem] leading-none font-semibold text-primary-foreground tabular-nums">
                        {itemCount}
                        <span className="sr-only"> items</span>
                      </span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>
    </header>
  )
}
