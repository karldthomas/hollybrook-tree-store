/** Product detail route; data comes from the catalog adapter and feeds the cart UI. */
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Ruler } from 'lucide-react'
import { AddToCart } from '@/components/product/add-to-cart'
import { AvailabilityBadge } from '@/components/product/availability-badge'
import { ProductImage } from '@/components/product/product-image'
import { getProduct } from '@/lib/api/products'
import { listProducts } from '@/lib/api/products'
import { formatPrice } from '@/lib/product-utils'

type Params = Promise<{ productId: string }>

export async function generateStaticParams() {
  const products = await listProducts()
  return products.map((product) => ({ productId: product.productId }))
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { productId } = await params
  const product = await getProduct(productId)
  return product ? { title: `${product.name} (${product.height})`, description: product.description } : {}
}

export default async function ProductPage({ params }: { params: Params }) {
  const { productId } = await params
  const product = await getProduct(productId)
  if (!product) notFound()

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-12">
      <Link
        href="/#trees"
        className="mb-6 inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        All trees
      </Link>

      <div className="grid gap-8 md:grid-cols-2 md:gap-12">
        <ProductImage imageS3Key={product.imageS3Key} alt={`${product.name}, ${product.height}`} size="lg" />

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <AvailabilityBadge product={product} className="self-start" />
            <h1 className="text-4xl font-semibold text-balance">{product.name}</h1>
            <p className="flex items-center gap-2 text-muted-foreground">
              <Ruler aria-hidden="true" className="size-4" />
              {product.height} tall
            </p>
            <p className="text-3xl font-semibold tabular-nums">{formatPrice(product.price)}</p>
          </div>

          <p className="leading-relaxed text-pretty">{product.description}</p>

          <AddToCart product={product} />
        </div>
      </div>
    </div>
  )
}
