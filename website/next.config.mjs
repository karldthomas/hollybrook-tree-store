/** @type {import('next').NextConfig} */
// The deployment hook enables static export; local development keeps the Next
// API routes available while the browser adapters select mock or AWS services.
const nextConfig = {
  output: process.env.NEXT_STATIC_EXPORT === 'true' ? 'export' : undefined,
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
