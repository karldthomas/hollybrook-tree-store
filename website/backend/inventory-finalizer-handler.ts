/**
 * Thin SQS-triggered Lambda adapter for the asynchronous OrderPlaced workflow.
 * The event stack points its SQS event source mapping at this handler.
 */
import { handleInventoryFinalizer } from './inventory-finalizer'

export async function handler(event: { Records?: Array<{ messageId?: string; body?: string }> }) {
  return handleInventoryFinalizer(event)
}
