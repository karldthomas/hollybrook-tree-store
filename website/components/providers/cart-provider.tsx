'use client'

/** Owns guest cart state and synchronizes signed-in carts through the cart adapter. */
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { useAuth } from '@/components/providers/auth-provider'
import { getCart, saveCart } from '@/lib/api/cart'
import type { AuthSession, CartItem, Product } from '@/lib/types'

interface CartContextValue {
  items: CartItem[]
  itemCount: number
  subtotal: number
  /** True when the cart is saved to the customer's account rather than held in this tab only. */
  isPersisted: boolean
  isLoading: boolean
  isSaving: boolean
  error: Error | null
  addItem: (product: Product, quantity: number) => Promise<void>
  setQuantity: (productId: string, quantity: number) => Promise<void>
  removeItem: (productId: string) => Promise<void>
  mergeGuestItemsInto: (session: AuthSession) => Promise<void>
  resetAfterOrder: () => Promise<void>
}

const CartContext = createContext<CartContextValue | null>(null)

function mergeItems(base: CartItem[], incoming: CartItem[]) {
  const merged = base.map((item) => ({ ...item }))
  for (const item of incoming) {
    const existing = merged.find((candidate) => candidate.productId === item.productId)
    if (existing) {
      existing.quantity = Math.min(existing.quantity + item.quantity, existing.availableQuantity)
    } else {
      merged.push({ ...item })
    }
  }
  return merged
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth()
  const { mutate: globalMutate } = useSWRConfig()
  const [guestItems, setGuestItems] = useState<CartItem[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<Error | null>(null)

  const cartKey = session ? ['cart', session.sub] : null
  const { data, error: loadError, isLoading, mutate } = useSWR(cartKey, () => getCart(session))

  const items = session ? (data?.items ?? []) : guestItems

  const commit = useCallback(
    async (next: CartItem[]) => {
      if (!session) {
        setGuestItems(next)
        return
      }
      setIsSaving(true)
      setSaveError(null)
      try {
        await mutate(saveCart(session, next), {
          optimisticData: { items: next, updatedAt: new Date().toISOString() },
          rollbackOnError: true,
          revalidate: false,
        })
      } catch (error) {
        setSaveError(error instanceof Error ? error : new Error('Could not save your cart.'))
      } finally {
        setIsSaving(false)
      }
    },
    [mutate, session],
  )

  const addItem = useCallback(
    async (product: Product, quantity: number) => {
      const line: CartItem = {
        productId: product.productId,
        name: product.name,
        height: product.height,
        price: product.price,
        imageS3Key: product.imageS3Key,
        quantity,
        availableQuantity: product.availableQuantity,
      }
      await commit(mergeItems(items, [line]))
    },
    [commit, items],
  )

  const setQuantity = useCallback(
    async (productId: string, quantity: number) => {
      await commit(
        items.map((item) =>
          item.productId === productId
            ? { ...item, quantity: Math.max(1, Math.min(quantity, item.availableQuantity)) }
            : item,
        ),
      )
    },
    [commit, items],
  )

  const removeItem = useCallback(
    async (productId: string) => {
      await commit(items.filter((item) => item.productId !== productId))
    },
    [commit, items],
  )

  const mergeGuestItemsInto = useCallback(
    async (nextSession: AuthSession) => {
      if (guestItems.length === 0) return
      const saved = await getCart(nextSession)
      const merged = await saveCart(nextSession, mergeItems(saved.items, guestItems))
      await globalMutate(['cart', nextSession.sub], merged, { revalidate: false })
      setGuestItems([])
    },
    [guestItems, globalMutate],
  )

  const resetAfterOrder = useCallback(async () => {
    await mutate({ items: [], updatedAt: new Date().toISOString() }, { revalidate: false })
  }, [mutate])

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
      subtotal: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
      isPersisted: Boolean(session),
      isLoading: Boolean(session) && isLoading,
      isSaving,
      error: saveError ?? (loadError as Error | undefined) ?? null,
      addItem,
      setQuantity,
      removeItem,
      mergeGuestItemsInto,
      resetAfterOrder,
    }),
    [items, session, isLoading, isSaving, saveError, loadError, addItem, setQuantity, removeItem, mergeGuestItemsInto, resetAfterOrder],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart must be used within CartProvider')
  return context
}
