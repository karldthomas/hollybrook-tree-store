/** Root storefront layout: shared metadata, accessibility shell, providers, header, and footer. */
import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Fraunces, Geist } from 'next/font/google'
import { AppProviders } from '@/components/providers/app-providers'
import { SiteHeader } from '@/components/site/site-header'
import { SiteFooter } from '@/components/site/site-footer'
import './globals.css'

const _geist = Geist({ subsets: ['latin'] })
const _fraunces = Fraunces({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: {
    default: 'Hollybrook Tree Farm — Fresh-cut Christmas trees',
    template: '%s · Hollybrook Tree Farm',
  },
  description:
    'Reserve a fresh-cut Fraser, Douglas, Noble, or Nordmann fir from Hollybrook Tree Farm and pick it up at our lot.',
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#f5f0e4',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="bg-background">
      <body className="flex min-h-dvh flex-col antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
        >
          Skip to content
        </a>
        <AppProviders>
          <SiteHeader />
          <main id="main" className="flex-1">
            {children}
          </main>
          <SiteFooter />
        </AppProviders>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
