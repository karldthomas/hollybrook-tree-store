'use client'

/** Collects the cart, requires authentication, and submits the idempotent order request. */
import { useRef, useState } from 'react'
import Link from 'next/link'
import { AlertCircle } from 'lucide-react'
import { SignInRequired } from '@/components/auth/sign-in-required'
import { OrderConfirmation } from '@/components/checkout/order-confirmation'
import { OutOfScopeNote } from '@/components/cart/out-of-scope-note'
import { useAuth } from '@/components/providers/auth-provider'
import { useCart } from '@/components/providers/cart-provider'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { ApiError, type InsufficientInventoryItem } from '@/lib/api/http'
import { createIdempotencyKey, placeOrder } from '@/lib/api/orders'
import { formatPrice } from '@/lib/product-utils'
import type { Order } from '@/lib/types'
import { cn } from '@/lib/utils'

export function CheckoutView() {
  const { session, status } = useAuth()
  const { items, subtotal, isLoading, resetAfterOrder } = useCart()
  const [placing, setPlacing] = useState(false)
  const [order, setOrder] = useState<Order | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shortages, setShortages] = useState<InsufficientInventoryItem[]>([])
  const idempotencyKeyRef = useRef<string | null>(null)

  if (order) return <OrderConfirmation order={order} />

  if (status === 'loading' || isLoading) {
    return <Skeleton aria-label="Loading checkout" className="h-72 w-full" />
  }

  if (!session) {
    return (
      <SignInRequired
        title="Sign in to check out"
        description="Orders are placed against your Hollybrook customer account so we can tag your tree for pickup."
      />
    )
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <h1 className="text-3xl font-semibold">Nothing to check out</h1>
        <Link href="/#trees" className={cn(buttonVariants(), 'h-10 px-5')}>
          Browse Christmas Trees
        </Link>
      </div>
    )
  }

  async function handlePlaceOrder() {
    setPlacing(true)
    setError(null)
    setShortages([])
    try {
      const idempotencyKey = idempotencyKeyRef.current ?? createIdempotencyKey()
      idempotencyKeyRef.current = idempotencyKey
      const placed = await placeOrder(
        session,
        items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
        idempotencyKey,
      )
      setOrder(placed)
      idempotencyKeyRef.current = null
      await resetAfterOrder()
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message)
        setShortages(caught.details.insufficientItems ?? [])
      } else {
        setError('We couldn\u2019t place your order. Please try again.')
      }
    } finally {
      setPlacing(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-4xl font-semibold">Review your order</h1>
        <p className="text-muted-foreground">Trees are paid for and picked up at the lot.</p>
      </div>

      {error && (
        <Alert variant="destructive" aria-live="assertive">
          <AlertCircle aria-hidden="true" />
          <AlertTitle>{error}</AlertTitle>
          {shortages.length > 0 && (
            <AlertDescription>
              <ul className="list-disc pl-4">
                {shortages.map((item) => (
                  <li key={item.productId}>
                    {item.name}: you requested {item.requested}, only {item.available} available.
                  </li>
                ))}
              </ul>
              <Link href="/cart" className="font-medium underline">
                Update your cart
              </Link>
            </AlertDescription>
          )}
        </Alert>
      )}

      <section aria-labelledby="order-lines-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
        <h2 id="order-lines-heading" className="text-xl font-semibold">
          Items
        </h2>
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.productId} className="flex items-center justify-between gap-4 text-sm">
              <span>
                <span className="font-medium">{item.name}</span>{' '}
                <span className="text-muted-foreground">
                  ({item.height}) × {item.quantity}
                </span>
              </span>
              <span className="tabular-nums">{formatPrice(item.price * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <Separator />
        <div className="flex items-center justify-between">
          <span className="font-medium">Merchandise subtotal</span>
          <span className="text-lg font-semibold tabular-nums">{formatPrice(subtotal)}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Final prices are confirmed by our order service when you place the order.
        </p>
        <OutOfScopeNote />
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link href="/cart" className={cn(buttonVariants({ variant: 'outline' }), 'h-11 px-5')}>
          Back to cart
        </Link>
        <Button className="h-11 px-6" onClick={handlePlaceOrder} disabled={placing}>
          {placing && <Spinner aria-hidden="true" />}
          {placing ? 'Placing order…' : 'Place Order'}
        </Button>
      </div>
    </div>
  )
}
