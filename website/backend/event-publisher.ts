/**
 * Publishes the asynchronous OrderPlaced boundary. The Order Lambda calls this
 * after persisting an order; SNS fans the event into the SQS inventory-finalizer
 * consumer defined by the events SAM stack.
 */
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns'
import type { OrderEventPublisher } from './repositories'
import type { StoredOrder } from './types'

export interface OrderPlacedEvent {
  eventType: 'OrderPlaced'
  eventId: string
  orderId: string
  customerId: string
  reservationId: string
  createdAt: string
}

export class SnsOrderEventPublisher implements OrderEventPublisher {
  private readonly client = new SNSClient({})

  constructor(private readonly topicArn: string | undefined) {}

  async publish(order: StoredOrder) {
    if (!this.topicArn) return
    const event: OrderPlacedEvent = {
      eventType: 'OrderPlaced',
      eventId: `ORDER_PLACED#${order.orderId}`,
      orderId: order.orderId,
      customerId: order.customerId,
      reservationId: order.reservationId,
      createdAt: order.createdAt,
    }
    await this.client.send(
      new PublishCommand({
        TopicArn: this.topicArn,
        Message: JSON.stringify(event),
        MessageAttributes: { eventType: { DataType: 'String', StringValue: event.eventType } },
      }),
    )
  }
}
