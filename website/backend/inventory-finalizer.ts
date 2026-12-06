/**
 * Consumes OrderPlaced messages from SQS and commits the existing reservation.
 * It performs no second inventory decrement, and conditional reservation
 * transitions make SQS redelivery safe.
 */
import { getRuntimeRepositories } from './runtime'

interface SqsRecord {
  messageId?: string
  body?: string
}

interface SqsEvent {
  Records?: SqsRecord[]
}

interface OrderPlacedEvent {
  eventType?: string
  eventId?: string
  orderId?: string
  reservationId?: string
}

function parseEvent(body: string): OrderPlacedEvent {
  const outer = JSON.parse(body) as { Message?: string }
  return JSON.parse(outer.Message ?? body) as OrderPlacedEvent
}

/**
 * Finalizes an existing reservation after OrderPlaced delivery. It never
 * subtracts inventory again; duplicate SQS deliveries become no-ops because
 * the reservation transition is conditional.
 */
export async function finalizeInventoryEvent(event: SqsEvent, repositories = getRuntimeRepositories()) {
  for (const record of event.Records ?? []) {
    const payload = parseEvent(record.body ?? '{}')
    if (payload.eventType !== 'OrderPlaced' || !payload.reservationId) continue
    const reservation = await repositories.reservations.finalize(payload.reservationId)
    console.info(
      JSON.stringify({
        level: 'info',
        message: 'inventory.reservation_finalized',
        eventId: payload.eventId,
        orderId: payload.orderId,
        reservationId: payload.reservationId,
        state: reservation?.state ?? 'MISSING',
      }),
    )
  }
  return { batchItemFailures: [] }
}

export async function handleInventoryFinalizer(event: SqsEvent) {
  return finalizeInventoryEvent(event)
}
