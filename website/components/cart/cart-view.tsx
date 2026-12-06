'use client'

/** Displays customer cart state and routes quantity changes through CartProvider. */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ShoppingBag, Trash2 } from 'lucide-react'
import { useLoginDialog } from '@/components/auth/login-dialog'
import { OutOfScopeNote } from '@/components/cart/out-of-scope-note'
import { ProductImage } from '@/components/product/product-image'
import { QuantityStepper } from '@/components/product/quantity-stepper'
import { useCart } from '@/components/providers/cart-provider'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { MAX_TREES_PER_ORDER } from '@/lib/config'
import { formatPrice } from '@/lib/product-utils'
import { cn } from '@/lib/utils'

export function CartView() {
  const router = useRouter()
  const { items, itemCount, subtotal, isLoading, isSaving, isPersisted, error, setQuantity, removeItem } = useCart()
  const { openLogin } = useLoginDialog()

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label="Loading cart" className="flex flex-col gap-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed bg-card px-6 py-16 text-center">
        <ShoppingBag aria-hidden="true" className="size-8 text-muted-foreground" />
        <div className="flex flex-col gap-1">
          <p className="text-lg font-medium">Your cart is empty</p>
          <p className="text-sm text-muted-foreground">Pick out a tree and it&apos;ll show up here.</p>
        </div>
        <Link href="/#trees" className={cn(buttonVariants(), 'h-10 px-5')}>
          Browse Christmas Trees
        </Link>
      </div>
    )
  }

  const overLimit = itemCount > MAX_TREES_PER_ORDER

  function handleCheckout() {
    if (isPersisted) {
      router.push('/checkout')
      return
    }
    openLogin({
      reason: 'Sign in to save your cart and continue to checkout.',
      onSuccess: () => router.push('/checkout'),
    })
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <section aria-labelledby="cart-items-heading" className="flex flex-col gap-4">
        <h2 id="cart-items-heading" className="sr-only">
          Items in your cart
        </h2>
        {error && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        )}
        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            const maxForLine = Math.min(item.availableQuantity, MAX_TREES_PER_ORDER)
            return (
              <li key={item.productId} className="flex gap-4 rounded-xl border bg-card p-3 sm:p-4">
                <Link href={`/trees/${item.productId}`} className="w-20 shrink-0 sm:w-24">
                  <ProductImage imageS3Key={item.imageS3Key} alt={`${item.name}, ${item.height}`} size="sm" />
                </Link>
                <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col gap-0.5">
                    <Link href={`/trees/${item.productId}`} className="font-serif text-lg font-semibold hover:underline">
                      {item.name}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {item.height} · {formatPrice(item.price)} each
                    </p>
                  </div>
                  <div className="flex items-end justify-between gap-4 sm:items-center">
                    <QuantityStepper
                      id={`cart-qty-${item.productId}`}
                      label={`Quantity of ${item.name}`}
                      hideLabel
                      value={item.quantity}
                      min={1}
                      max={maxForLine}
                      disabled={isSaving}
                      onChange={(next) => setQuantity(item.productId, next)}
                    />
                    <p className="w-20 text-right font-semibold tabular-nums">
                      {formatPrice(item.price * item.quantity)}
                    </p>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeItem(item.productId)}
                      disabled={isSaving}
                      aria-label={`Remove ${item.name} from cart`}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <aside aria-labelledby="summary-heading" className="flex h-fit flex-col gap-4 rounded-xl border bg-card p-5 lg:sticky lg:top-24">
        <h2 id="summary-heading" className="text-xl font-semibold">
          Summary
        </h2>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {itemCount} {itemCount === 1 ? 'tree' : 'trees'}
          </span>
          <span className="tabular-nums">{formatPrice(subtotal)}</span>
        </div>
        <Separator />
        <div className="flex items-center justify-between">
          <span className="font-medium">Merchandise subtotal</span>
          <span className="text-lg font-semibold tabular-nums">{formatPrice(subtotal)}</span>
        </div>
        {overLimit && (
          <p role="alert" className="text-sm text-berry">
            Orders are limited to {MAX_TREES_PER_ORDER} trees. Remove {itemCount - MAX_TREES_PER_ORDER} to continue.
          </p>
        )}
        <Button className="h-11" onClick={handleCheckout} disabled={overLimit || isSaving}>
          {isPersisted ? 'Proceed to Checkout' : 'Sign in to Checkout'}
        </Button>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {isPersisted ? (isSaving ? 'Saving cart…' : 'Cart saved to your account.') : 'Guest cart — not saved until you sign in.'}
        </p>
        <OutOfScopeNote />
      </aside>
    </div>
  )
}
