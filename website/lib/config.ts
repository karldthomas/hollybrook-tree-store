/**
 * Public runtime configuration. Empty AWS settings select browser mock mode;
 * deployment hooks inject API, image CDN, and Cognito outputs into the export.
 */
export const appConfig = {
  /** API Gateway stage URL, e.g. https://abc123.execute-api.us-east-1.amazonaws.com/prod */
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? '',
  /** CloudFront distribution in front of the product-images S3 bucket. */
  /** Local generated assets are served from /images until CloudFront is configured. */
  imageCdnBaseUrl: process.env.NEXT_PUBLIC_IMAGE_CDN_URL ?? '/images',
  cognito: {
    region: process.env.NEXT_PUBLIC_COGNITO_REGION ?? '',
    userPoolId: process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID ?? '',
    userPoolClientId: process.env.NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID ?? '',
  },
} as const

/** Until an API base URL is configured, every service call is served by the in-browser mock backend. */
export const isMockApi = appConfig.apiBaseUrl === ''
export const isStaticExport = process.env.NEXT_PUBLIC_STATIC_EXPORT === 'true'

export const isMockAuth =
  appConfig.cognito.userPoolId === '' || appConfig.cognito.userPoolClientId === ''

export const MAX_TREES_PER_ORDER = 6
