/** Presentation helpers that turn authoritative product records into storefront labels and prices. */
import { appConfig } from '@/lib/config'
import type { Product } from '@/lib/types'

const priceFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

export function formatPrice(cents: number) {
  return priceFormatter.format(cents / 100)
}

export function isPurchasable(product: Pick<Product, 'availableQuantity' | 'reservationState'>) {
  return (
    product.availableQuantity > 0 &&
    product.reservationState !== 'SOLD_OUT' &&
    product.reservationState !== 'RESERVED'
  )
}

export type AvailabilityTone = 'available' | 'low' | 'unavailable'

export function getAvailability(product: Pick<Product, 'availableQuantity' | 'reservationState'>): {
  label: string
  tone: AvailabilityTone
} {
  if (product.reservationState === 'RESERVED') {
    return { label: 'All reserved', tone: 'unavailable' }
  }
  if (!isPurchasable(product)) {
    return { label: 'Sold out', tone: 'unavailable' }
  }
  if (product.reservationState === 'LOW_STOCK' || product.availableQuantity <= 3) {
    return { label: `Only ${product.availableQuantity} left`, tone: 'low' }
  }
  return { label: `${product.availableQuantity} in stock`, tone: 'available' }
}

/** Returns a CloudFront URL once a CDN is configured; null keeps the placeholder in place. */
export function getProductImageUrl(imageS3Key: string): string | null {
  if (!appConfig.imageCdnBaseUrl || !imageS3Key) return null
  return `${appConfig.imageCdnBaseUrl.replace(/\/$/, '')}/${imageS3Key}`
}
