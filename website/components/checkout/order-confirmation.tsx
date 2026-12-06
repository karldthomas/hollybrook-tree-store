'use client'

/** Renders the successful order response returned by the Order API. */
import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { CircleCheck } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { formatPrice } from '@/lib/product-utils'
import type { Order } from '@/lib/types'
import { cn } from '@/lib/utils'

export function OrderConfirmation({ order }: { order: Order }) {
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-secondary text-primary">
          <CircleCheck aria-hidden="true" className="size-7" />
        </span>
        <h1 ref={headingRef} tabIndex={-1} className="text-4xl font-semibold outline-none">
          Your trees are reserved
        </h1>
        <p className="max-w-md leading-relaxed text-pretty text-muted-foreground">
          We&apos;ll tag them with your name. Show this order number at the lot to pay and pick up.
        </p>
      </div>

      <section aria-label="Order details" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Order number</dt>
            <dd className="font-mono font-semibold">{order.orderId}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Status</dt>
            <dd>
              <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-secondary-foreground">
                {order.status}
              </span>
            </dd>
          </div>
        </dl>
        <Separator />
        <ul className="flex flex-col gap-2 text-sm">
          {order.items.map((line) => (
            <li key={line.productId} className="flex justify-between gap-4">
              <span>
                {line.name} × {line.quantity}
              </span>
              <span className="tabular-nums">{formatPrice(line.unitPrice * line.quantity)}</span>
            </li>
          ))}
        </ul>
        <Separator />
        <div className="flex justify-between">
          <span className="font-medium">Merchandise subtotal</span>
          <span className="text-lg font-semibold tabular-nums">{formatPrice(order.merchandiseSubtotal)}</span>
        </div>
      </section>

      <Link href="/#trees" className={cn(buttonVariants({ variant: 'outline' }), 'h-11 self-center px-5')}>
        Continue browsing
      </Link>
    </div>
  )
}
