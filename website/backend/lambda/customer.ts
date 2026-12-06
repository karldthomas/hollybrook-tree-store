/**
 * Cognito-protected Customer Lambda entry point. Routing and customer identity
 * handling live in the shared backend handler so local and AWS paths match.
 */
export { handler } from '../handler'
