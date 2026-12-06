/** Resolves stable S3 image keys through the configured CloudFront image origin. */
import { TreePine } from 'lucide-react'
import { getProductImageUrl } from '@/lib/product-utils'
import { cn } from '@/lib/utils'

interface ProductImageProps {
  imageS3Key: string
  alt: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/**
 * Fixed-ratio product image frame. Local development uses the generated
 * `/images` assets by default; a configured CloudFront base replaces that
 * local path without changing the layout.
 */
export function ProductImage({ imageS3Key, alt, size = 'md', className }: ProductImageProps) {
  const src = getProductImageUrl(imageS3Key)

  return (
    <div
      className={cn(
        'relative aspect-[4/5] w-full overflow-hidden rounded-lg bg-placeholder',
        size === 'sm' && 'aspect-square rounded-md',
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- CDN host is environment-specific; switch to next/image once remotePatterns is configured.
        <img src={src} alt={alt} className="absolute inset-0 size-full object-cover" loading="lazy" />
      ) : (
        <div
          role="img"
          aria-label={`${alt} — image coming soon`}
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-card to-placeholder text-muted-foreground"
        >
          <TreePine
            aria-hidden="true"
            className={cn('text-primary/35', size === 'sm' ? 'size-6' : size === 'lg' ? 'size-16' : 'size-10')}
            strokeWidth={1.25}
          />
          {size !== 'sm' && (
            <span className={cn('font-medium tracking-wide', size === 'lg' ? 'text-sm' : 'text-xs')}>
              Tree image placeholder
            </span>
          )}
        </div>
      )}
    </div>
  )
}
