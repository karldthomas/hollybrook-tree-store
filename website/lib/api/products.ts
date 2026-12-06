/** Catalog adapter used by the storefront; it switches between mock/static data and the public API. */
import { isMockApi, isStaticExport } from '@/lib/config'
import { ApiError, apiRequest, wait } from '@/lib/api/http'
import { products as mockProducts } from '@/lib/mock/products'
import type { Product } from '@/lib/types'

/** GET /products — public catalog route on API Gateway. */
export async function listProducts(): Promise<Product[]> {
  if (isMockApi || isStaticExport) {
    await wait(250)
    return mockProducts.filter(
      (product) =>
        product.availableQuantity > 0 &&
        product.reservationState !== 'RESERVED' &&
        product.reservationState !== 'SOLD_OUT',
    )
  }
  return apiRequest<Product[]>('/products', { cache: 'no-store' })
}

/** GET /products/{productId} — returns null when the product does not exist. */
export async function getProduct(productId: string): Promise<Product | null> {
  if (isMockApi || isStaticExport) {
    await wait(150)
    return mockProducts.find((product) => product.productId === productId) ?? null
  }
  try {
    return await apiRequest<Product>(`/products/${encodeURIComponent(productId)}`, {
      cache: 'no-store',
    })
  } catch (error) {
    if (error instanceof ApiError && error.code === 'NOT_FOUND') return null
    throw error
  }
}
