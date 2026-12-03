/**
 * Serves files of public buckets (avatars, task and wiki images).
 * Private buckets are only readable through their access-checked routes.
 *
 * @module app/api/files
 */

import { getStorage, isPublicBucket, InvalidStoragePathError } from '@/server/storage/storage';

export const dynamic = 'force-dynamic';

/**
 * @param _request - Incoming request
 * @param context - Route params: bucket and path segments
 * @returns The file, 404 when missing or not public
 */
export async function GET(_request: Request, context: { params: Promise<{ bucket: string; path: string[] }> }) {
     const { bucket, path } = await context.params;
     if (!isPublicBucket(bucket)) return new Response('Not found', { status: 404 });
     try {
          const file = await getStorage().read(bucket, path.join('/'));
          if (!file) return new Response('Not found', { status: 404 });
          return new Response(new Uint8Array(file.data), {
               headers: {
                    'Content-Type': file.contentType,
                    'Cache-Control': 'public, max-age=3600',
                    'X-Content-Type-Options': 'nosniff',
                    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
               },
          });
     } catch (err) {
          if (err instanceof InvalidStoragePathError) return new Response('Not found', { status: 404 });
          throw err;
     }
}
