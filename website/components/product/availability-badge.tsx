/** Maps backend inventory state to the customer-facing availability label. */
import { getAvailability } from '@/lib/product-utils'
import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'

export function AvailabilityBadge({
  product,
  className,
}: {
  product: Pick<Product, 'availableQuantity' | 'reservationState'>
  className?: string
}) {
  const { label, tone } = getAvailability(product)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium',
        tone === 'available' && 'bg-secondary text-secondary-foreground',
        tone === 'low' && 'bg-berry/10 text-berry',
        tone === 'unavailable' && 'bg-muted text-muted-foreground',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-1.5 rounded-full',
          tone === 'available' && 'bg-primary',
          tone === 'low' && 'bg-berry',
          tone === 'unavailable' && 'bg-muted-foreground/50',
        )}
      />
      {label}
    </span>
  )
}
