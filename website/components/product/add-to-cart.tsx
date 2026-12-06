'use client'

/** Adds an authoritative catalog product to the browser cart after quantity validation. */
import { useState } from 'react'
import Link from 'next/link'
import { Check, CircleSlash } from 'lucide-react'
import { QuantityStepper } from '@/components/product/quantity-stepper'
import { useCart } from '@/components/providers/cart-provider'
import { Button, buttonVariants } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { MAX_TREES_PER_ORDER } from '@/lib/config'
import { getAvailability, isPurchasable } from '@/lib/product-utils'
import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'

export function AddToCart({ product }: { product: Product }) {
  const { items, addItem, isSaving, isPersisted } = useCart()
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState(false)

  if (!isPurchasable(product)) {
    const { label } = getAvailability(product)
    return (
      <div role="status" className="flex items-start gap-3 rounded-xl border bg-muted p-4">
        <CircleSlash aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="flex flex-col gap-1">
          <p className="font-medium">{label} — unavailable to reserve</p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {product.reservationState === 'RESERVED'
              ? 'Every tree of this size is held for other customers. Holds that aren\u2019t picked up are released daily.'
              : 'This tree is out of stock for now. Take a look at our other firs.'}
          </p>
        </div>
      </div>
    )
  }

  const inCart = items.find((item) => item.productId === product.productId)?.quantity ?? 0
  const maxAddable = Math.max(0, Math.min(product.availableQuantity, MAX_TREES_PER_ORDER) - inCart)

  async function handleAdd() {
    await addItem(product, quantity)
    setAdded(true)
    setQuantity(1)
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      {maxAddable > 0 ? (
        <div className="flex flex-wrap items-end gap-3">
          <QuantityStepper
            id={`qty-${product.productId}`}
            label="Quantity"
            value={Math.min(quantity, maxAddable)}
            min={1}
            max={maxAddable}
            onChange={(next) => {
              setQuantity(next)
              setAdded(false)
            }}
          />
          <Button className="h-10 flex-1 px-5" onClick={handleAdd} disabled={isSaving}>
            {isSaving && <Spinner aria-hidden="true" />}
            Add to Cart
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          You&apos;ve added the most we can reserve of this tree for one order.
        </p>
      )}

      <div aria-live="polite" className="text-sm">
        {added && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex items-center gap-1.5 font-medium text-primary">
              <Check aria-hidden="true" className="size-4" />
              Added — {inCart} in your cart
            </span>
            <Link href="/cart" className={cn(buttonVariants({ variant: 'link' }), 'h-auto p-0')}>
              View cart
            </Link>
          </p>
        )}
      </div>

      {!isPersisted && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Sign in to save your cart to your account and place an order.
        </p>
      )}
    </div>
  )
}
