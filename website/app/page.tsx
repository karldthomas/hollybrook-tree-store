/** Public catalog page rendered by the static storefront. */
import { Suspense } from 'react'
import { Hero } from '@/components/home/hero'
import { ProductGrid, ProductGridSkeleton } from '@/components/product/product-grid'

export default function HomePage() {
  return (
    <>
      <Hero />
      <section id="trees" aria-labelledby="trees-heading" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-14 sm:px-6">
        <div className="mb-8 flex flex-col gap-2">
          <h2 id="trees-heading" className="text-3xl font-semibold text-balance">
            This season&apos;s trees
          </h2>
          <p className="max-w-xl leading-relaxed text-pretty text-muted-foreground">
            Every tree is cut within a day of pickup. Reserve yours online and we&apos;ll tag it on the lot.
          </p>
        </div>
        <Suspense fallback={<ProductGridSkeleton />}>
          <ProductGrid />
        </Suspense>
      </section>
    </>
  )
}
