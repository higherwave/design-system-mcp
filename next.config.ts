import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // The rules package is TypeScript source in this repo (packages/rules), compiled with the app.
  transpilePackages: ['@higherwave/design-rules'],
  outputFileTracingIncludes: {
    '/api/mcp': ['./registry/**/*'],
  },
}

export default nextConfig
