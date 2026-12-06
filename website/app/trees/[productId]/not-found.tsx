/** Fallback rendered when the catalog adapter cannot resolve a product ID. */
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export default function ProductNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">
      <h1 className="text-3xl font-semibold">We couldn&apos;t find that tree</h1>
      <p className="leading-relaxed text-muted-foreground">It may have been removed from this season&apos;s catalog.</p>
      <Link href="/#trees" className={cn(buttonVariants(), 'h-10 px-5')}>
        Browse all trees
      </Link>
    </div>
  )
}
