import type { NextConfig } from 'next';

/**
 * Security headers sent with every response. The content policy only limits
 * framing; a full script policy needs a nonce setup and is left for later.
 */
const SECURITY_HEADERS = [
     { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
     { key: 'X-Content-Type-Options', value: 'nosniff' },
     { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
     { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
     { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
     { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=()' },
];

const nextConfig: NextConfig = {
     output: 'standalone',
     poweredByHeader: false,
     /**
      * @returns Security headers for all routes
      */
     async headers() {
          return [{ source: '/:path*', headers: SECURITY_HEADERS }];
     },
     images: {
          remotePatterns: [
               {
                    protocol: 'https',
                    hostname: 'lh3.googleusercontent.com',
                    port: '',
                    pathname: '/**',
               },
               {
                    protocol: 'https',
                    hostname: 'ui-avatars.com',
                    port: '',
                    pathname: '/**',
               },
               {
                    protocol: 'https',
                    hostname: 'avatars.githubusercontent.com',
                    port: '',
                    pathname: '/**',
               },
          ],
     },
};

export default nextConfig;
