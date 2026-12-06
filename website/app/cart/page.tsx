/** Authenticated cart page backed by the shared cart provider. */
import type { Metadata } from 'next'
import { CartView } from '@/components/cart/cart-view'

export const metadata: Metadata = { title: 'My Cart' }

export default function CartPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-4xl font-semibold">My Cart</h1>
      <CartView />
    </div>
  )
}
