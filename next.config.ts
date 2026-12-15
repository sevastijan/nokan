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

/**
 * Public share pages may be embedded on other sites (`<iframe>`); whether a
 * given page allows it is decided by the page itself (its owner's setting).
 */
const SHARE_HEADERS = [
     ...SECURITY_HEADERS.filter((h) => h.key !== 'X-Frame-Options' && h.key !== 'Content-Security-Policy'),
     { key: 'Content-Security-Policy', value: 'frame-ancestors *' },
];

const nextConfig: NextConfig = {
     output: 'standalone',
     poweredByHeader: false,
     /** xmllint-wasm loads its wasm and worker from its own folder at run time; bundling breaks the file tracing. */
     serverExternalPackages: ['xmllint-wasm'],
     /**
      * @returns Security headers for all routes (embeddable share pages apart)
      */
     async headers() {
          return [
               { source: '/((?!share/docs/).*)', headers: SECURITY_HEADERS },
               { source: '/share/docs/:path*', headers: SHARE_HEADERS },
          ];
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
