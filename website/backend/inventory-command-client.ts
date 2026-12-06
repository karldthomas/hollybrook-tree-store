/**
 * Order-to-Inventory Lambda client. The deployed Order Lambda uses synchronous
 * request/response invocations for reservation and release; local mode swaps in
 * the repository-backed implementation through the same interface.
 */
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda'
import { BackendError } from './errors'
import type { InventoryCommandService } from './repositories'
import type { ReservationRecord } from './types'
import type { InventoryCommandRequest, InventoryCommandResponse } from './inventory-command'

export class LambdaInventoryCommandService implements InventoryCommandService {
  private readonly client = new LambdaClient({})

  constructor(private readonly functionName: string) {}

  async reserve(reservation: ReservationRecord) {
    const response = await this.invoke({ operation: 'reserve', reservation })
    if (!response.ok) throw new BackendError(response.error.code, response.error.message, response.error.details)
    if (!response.reservation) throw new Error('Inventory Lambda returned no reservation.')
    return response.reservation
  }

  async release(reservationId: string) {
    const response = await this.invoke({ operation: 'release', reservationId })
    if (!response.ok) throw new BackendError(response.error.code, response.error.message, response.error.details)
  }

  private async invoke(command: InventoryCommandRequest): Promise<InventoryCommandResponse> {
    const result = await this.client.send(
      new InvokeCommand({
        FunctionName: this.functionName,
        InvocationType: 'RequestResponse',
        Payload: Buffer.from(JSON.stringify(command)),
      }),
    )
    const payload = JSON.parse(Buffer.from(result.Payload ?? []).toString('utf8')) as InventoryCommandResponse & {
      errorMessage?: string
    }
    if (result.FunctionError) throw new Error(payload.errorMessage ?? 'Inventory Lambda failed.')
    return payload
  }
}
