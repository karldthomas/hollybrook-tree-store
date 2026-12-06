/**
 * Inventory Lambda entry point. API Gateway requests use the shared HTTP router;
 * internal Order Lambda invocations carry an inventory command and use the
 * synchronous command handler instead.
 */
import { handler as httpHandler, type ApiGatewayHttpEvent } from '../handler'
import { handler as commandHandler } from '../inventory-command-handler'
import type { InventoryCommandRequest } from '../inventory-command'

export async function handler(event: ApiGatewayHttpEvent | InventoryCommandRequest) {
  if (typeof event === 'object' && event !== null && 'operation' in event) {
    return commandHandler(event as InventoryCommandRequest)
  }
  return httpHandler(event as ApiGatewayHttpEvent)
}
