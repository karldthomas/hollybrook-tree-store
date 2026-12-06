/**
 * Authenticated Order Lambda entry point. The shared handler performs checkout,
 * invokes Inventory for reservation, persists the order, and publishes SNS.
 */
export { handler } from '../handler'
