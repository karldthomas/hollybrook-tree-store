/**
 * Internal Inventory Lambda entry point for commands invoked by the Order
 * Lambda. It resolves the runtime repositories and delegates to the command
 * service so the same contract works in AWS and local tests.
 */
import { getRuntimeRepositories } from './runtime'
import { executeInventoryCommand, type InventoryCommandRequest } from './inventory-command'

export async function handler(command: InventoryCommandRequest) {
  const repositories = getRuntimeRepositories()
  return executeInventoryCommand(command, repositories)
}
