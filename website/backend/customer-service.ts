/**
 * Customer-domain use cases for carts and profiles. The shared API router
 * calls these functions for both API Gateway requests and the local Next.js
 * adapter; the repository interface keeps DynamoDB and in-memory modes aligned.
 */
import { BackendError } from './errors'
import { MAX_TREES_PER_ORDER } from './order-service'
import type { BackendRepositories } from './repositories'
import { toPublicProduct } from './types'
import type { CustomerIdentity } from './types'
import type { Cart, CartItem, ContactPreferences, CustomerProfile, ProfileUpdateInput } from '@/lib/types'

const PHONE_PATTERN = /^\+?[1-9]\d{9,14}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function defaultPreferences(): ContactPreferences {
  return { orderUpdatesByEmail: true, orderUpdatesBySms: false, seasonalNews: false }
}

function defaultProfile(identity: CustomerIdentity): CustomerProfile {
  return {
    displayName: identity.username ?? 'Hollybrook customer',
    email: identity.email ?? `${identity.sub.slice(0, 12)}@demo.hollybrook.example`,
    phoneNumber: '',
    contactPreferences: defaultPreferences(),
  }
}

function emptyCart(): Cart {
  return { items: [], updatedAt: new Date().toISOString() }
}

export async function getCustomerCart(customerId: string, repositories: BackendRepositories): Promise<Cart> {
  const record = await repositories.customers.getCart(customerId)
  return record ?? emptyCart()
}

export async function replaceCustomerCart(
  customerId: string,
  input: unknown,
  repositories: BackendRepositories,
): Promise<Cart> {
  if (!isRecord(input) || !Array.isArray(input.items)) {
    throw new BackendError('VALIDATION_ERROR', 'Cart items must be an array.', { fieldErrors: { items: 'Invalid cart.' } })
  }

  const fieldErrors: Record<string, string> = {}
  const requestedItems: Array<{ productId: string; quantity: number }> = []
  const seen = new Set<string>()

  input.items.forEach((rawLine, index) => {
    if (!isRecord(rawLine)) {
      fieldErrors[`items.${index}`] = 'Each cart item must include a product ID and quantity.'
      return
    }
    const productId = typeof rawLine.productId === 'string' ? rawLine.productId.trim() : ''
    const quantity = rawLine.quantity
    if (!productId || seen.has(productId)) fieldErrors[`items.${index}.productId`] = 'Each tree may appear only once.'
    if (!Number.isInteger(quantity) || (quantity as number) < 1) {
      fieldErrors[`items.${index}.quantity`] = 'Quantity must be a whole number of at least 1.'
    }
    if (!productId || seen.has(productId) || !Number.isInteger(quantity) || (quantity as number) < 1) return

    seen.add(productId)
    requestedItems.push({ productId, quantity: quantity as number })
  })

  const catalog = await Promise.all(requestedItems.map((item) => repositories.products.get(item.productId)))
  const normalizedItems: CartItem[] = []
  requestedItems.forEach((item, index) => {
    const product = catalog[index]
    if (!product) {
      fieldErrors[`items.${index}.productId`] = 'This tree is no longer listed.'
      return
    }
    if (product.availableQuantity < 1 || product.reservationState === 'SOLD_OUT' || product.reservationState === 'RESERVED') {
      fieldErrors[`items.${index}.productId`] = 'This tree is currently unavailable.'
      return
    }
    normalizedItems.push({
      ...toPublicProduct(product),
      quantity: Math.min(item.quantity, product.availableQuantity),
    })
  })

  const itemCount = normalizedItems.reduce((sum, item) => sum + item.quantity, 0)
  if (itemCount > MAX_TREES_PER_ORDER) fieldErrors.items = `Orders are limited to ${MAX_TREES_PER_ORDER} trees.`
  if (Object.keys(fieldErrors).length > 0) {
    throw new BackendError('VALIDATION_ERROR', 'Please fix the highlighted cart fields.', { fieldErrors })
  }

  const cart: Cart = { items: normalizedItems, updatedAt: new Date().toISOString() }
  await repositories.customers.putCart({ customerId, ...cart })
  return cart
}

export async function getCustomerProfile(
  identity: CustomerIdentity,
  repositories: BackendRepositories,
): Promise<CustomerProfile> {
  const existing = await repositories.customers.getProfile(identity.sub)
  if (existing) return existing.profile

  const profile = { customerId: identity.sub, profile: defaultProfile(identity), updatedAt: new Date().toISOString() }
  try {
    await repositories.customers.createProfile(profile)
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'PROFILE_EXISTS') throw error
    const raced = await repositories.customers.getProfile(identity.sub)
    if (raced) return raced.profile
    throw new BackendError('UNKNOWN', 'We could not create your profile.')
  }
  return profile.profile
}

export function validateCustomerProfile(input: unknown): ProfileUpdateInput {
  if (!isRecord(input)) {
    throw new BackendError('VALIDATION_ERROR', 'Profile input must be an object.', { fieldErrors: { profile: 'Invalid profile.' } })
  }
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : ''
  const phoneNumber = typeof input.phoneNumber === 'string' ? input.phoneNumber.trim() : ''
  const preferences = input.contactPreferences
  const fieldErrors: Record<string, string> = {}
  if (displayName.length < 2 || displayName.length > 60) fieldErrors.displayName = 'Display name must be between 2 and 60 characters.'
  const normalizedPhone = phoneNumber.replace(/[\s().-]/g, '')
  if (normalizedPhone && !PHONE_PATTERN.test(normalizedPhone)) fieldErrors.phoneNumber = 'Enter a valid phone number.'
  if (!isRecord(preferences)) {
    fieldErrors.contactPreferences = 'Choose your contact preferences.'
  } else if (
    typeof preferences.orderUpdatesByEmail !== 'boolean' ||
    typeof preferences.orderUpdatesBySms !== 'boolean' ||
    typeof preferences.seasonalNews !== 'boolean'
  ) {
    fieldErrors.contactPreferences = 'Choose your contact preferences.'
  } else if (preferences.orderUpdatesBySms && !normalizedPhone) {
    fieldErrors.phoneNumber = 'Add a phone number to receive text updates.'
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new BackendError('VALIDATION_ERROR', 'Please fix the highlighted profile fields.', { fieldErrors })
  }
  return {
    displayName,
    phoneNumber,
    contactPreferences: preferences as ContactPreferences,
  }
}

export async function updateCustomerProfile(
  identity: CustomerIdentity,
  input: unknown,
  repositories: BackendRepositories,
): Promise<CustomerProfile> {
  const update = validateCustomerProfile(input)
  const existing = await repositories.customers.getProfile(identity.sub)
  const profile = {
    customerId: identity.sub,
    profile: { ...(existing?.profile ?? defaultProfile(identity)), ...update },
    updatedAt: new Date().toISOString(),
  }
  await repositories.customers.updateProfile(profile)
  return profile.profile
}
