/** Catalog card linking a product record to its detail view and purchase controls. */
import Link from 'next/link'
import { AvailabilityBadge } from '@/components/product/availability-badge'
import { ProductImage } from '@/components/product/product-image'
import { buttonVariants } from '@/components/ui/button'
import { formatPrice, isPurchasable } from '@/lib/product-utils'
import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'

export function ProductCard({ product }: { product: Product }) {
  const purchasable = isPurchasable(product)
  const href = `/trees/${product.productId}`

  return (
    <article className="group flex flex-col gap-4 rounded-xl border bg-card p-3 transition-shadow hover:shadow-md">
      <ProductImage
        imageS3Key={product.imageS3Key}
        alt={`${product.name}, ${product.height}`}
        className={cn(!purchasable && 'opacity-60')}
      />
      <div className="flex flex-1 flex-col gap-3 px-1 pb-1">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="text-lg leading-snug font-semibold text-balance">{product.name}</h3>
            <p className="text-sm text-muted-foreground">{product.height}</p>
          </div>
          <p className="text-lg font-semibold tabular-nums">{formatPrice(product.price)}</p>
        </div>
        <div className="mt-auto flex items-center justify-between gap-3">
          <AvailabilityBadge product={product} />
          <Link
            href={href}
            className={cn(buttonVariants({ variant: purchasable ? 'default' : 'outline' }), 'h-9 px-3.5')}
            aria-label={`View details for ${product.name}, ${product.height}`}
          >
            View Details
          </Link>
        </div>
      </div>
    </article>
  )
}
