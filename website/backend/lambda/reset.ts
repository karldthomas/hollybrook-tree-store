/**
 * Demo maintenance Lambda entry point. Access is enforced by the shared router
 * and the DemoResetAdmins Cognito group before reset-service touches data.
 */
export { handler } from '../handler'
