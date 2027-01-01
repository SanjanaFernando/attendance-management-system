import type { NextConfig } from 'next';
import { securityHeaders } from './src/lib/security-headers';

const headers = securityHeaders({
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1',
  isDev: process.env.NODE_ENV === 'development',
});

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // The Playwright smoke test (T28) builds into its own folder so it never overwrites .next.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    return [{ source: '/:path*', headers }];
  },
};

export default nextConfig;
