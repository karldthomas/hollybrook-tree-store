/** Server-rendered catalog boundary that loads products through the catalog adapter. */
import { TreePine } from 'lucide-react'
import { ProductCard } from '@/components/product/product-card'
import { Skeleton } from '@/components/ui/skeleton'
import { listProducts } from '@/lib/api/products'

export async function ProductGrid() {
  const products = await listProducts()

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-16 text-center">
        <TreePine aria-hidden="true" className="size-8 text-muted-foreground" />
        <p className="font-medium">No trees are listed right now.</p>
        <p className="text-sm text-muted-foreground">New stock arrives each morning — check back soon.</p>
      </div>
    )
  }

  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {products.map((product) => (
        <li key={product.productId} className="flex">
          <div className="w-full">
            <ProductCard product={product} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function ProductGridSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading trees" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex flex-col gap-4 rounded-xl border bg-card p-3">
          <Skeleton className="aspect-[4/5] w-full rounded-lg" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
    </div>
  )
}
