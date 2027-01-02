/**
 * File storage for uploads (attachments, images, avatars).
 *
 * Files live on the local filesystem under STORAGE_DIR (a Docker volume in
 * production), laid out as `<bucket>/<path>`. Public buckets are served by
 * GET /api/files/<bucket>/<path>; private buckets only through routes that
 * check access first and then call `read`. Pictures of newsletter issues have
 * their own public bucket: a mail client fetches them without a session.
 *
 * @module server/storage/storage
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';

/** Buckets whose files anyone with the URL may read (unguessable names). */
export const PUBLIC_BUCKETS = ['avatars', 'task-images', 'wiki-images', 'newsletter-images'] as const;

/** Buckets read only through access-checked routes. */
export const PRIVATE_BUCKETS = ['attachments', 'chat-attachments', 'test-images'] as const;

export type PublicBucket = (typeof PUBLIC_BUCKETS)[number];
export type Bucket = PublicBucket | (typeof PRIVATE_BUCKETS)[number];

/** Content types by file extension, for serving files. */
const CONTENT_TYPES: Record<string, string> = {
     '.png': 'image/png',
     '.jpg': 'image/jpeg',
     '.jpeg': 'image/jpeg',
     '.gif': 'image/gif',
     '.webp': 'image/webp',
     '.svg': 'image/svg+xml',
     '.avif': 'image/avif',
     '.pdf': 'application/pdf',
     '.txt': 'text/plain; charset=utf-8',
     '.csv': 'text/csv; charset=utf-8',
     '.json': 'application/json',
     '.zip': 'application/zip',
     '.mp4': 'video/mp4',
     '.webm': 'video/webm',
     '.mp3': 'audio/mpeg',
     '.doc': 'application/msword',
     '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
     '.xls': 'application/vnd.ms-excel',
     '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/**
 * @param bucket - Bucket name
 * @returns Whether the bucket's files are served publicly
 */
export function isPublicBucket(bucket: string): bucket is PublicBucket {
     return (PUBLIC_BUCKETS as readonly string[]).includes(bucket);
}

/**
 * @param bucket - Bucket name
 * @returns Whether the bucket exists
 */
export function isBucket(bucket: string): bucket is Bucket {
     return isPublicBucket(bucket) || (PRIVATE_BUCKETS as readonly string[]).includes(bucket);
}

/**
 * @param filePath - Path or name of a file
 * @returns Content type guessed from the extension
 */
export function contentTypeOf(filePath: string): string {
     return CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Error for a path that would leave its bucket.
 */
export class InvalidStoragePathError extends Error {
     constructor(filePath: string) {
          super(`Invalid storage path: ${filePath}`);
          this.name = 'InvalidStoragePathError';
     }
}

/**
 * Filesystem-backed storage.
 */
export class FileStorage {
     /**
      * @param root - Directory holding one subdirectory per bucket
      */
     constructor(private readonly root: string) {}

     /**
      * Resolves a bucket path to an absolute file path, refusing traversal.
      *
      * @param bucket - Bucket
      * @param filePath - Path inside the bucket
      * @returns Absolute path
      * @throws InvalidStoragePathError for empty, absolute or escaping paths
      */
     resolve(bucket: Bucket, filePath: string): string {
          if (!filePath || filePath.includes('\0') || path.isAbsolute(filePath)) throw new InvalidStoragePathError(filePath);
          const base = path.resolve(this.root, bucket);
          const full = path.resolve(base, filePath);
          if (!full.startsWith(base + path.sep)) throw new InvalidStoragePathError(filePath);
          return full;
     }

     /**
      * Writes a file, creating folders as needed.
      *
      * @param bucket - Bucket
      * @param filePath - Path inside the bucket
      * @param data - File contents
      * @param opts - upsert: replace an existing file (default false: fail if it exists)
      */
     async write(bucket: Bucket, filePath: string, data: Buffer | Uint8Array, opts: { upsert?: boolean } = {}): Promise<void> {
          const full = this.resolve(bucket, filePath);
          await fs.mkdir(path.dirname(full), { recursive: true });
          await fs.writeFile(full, data, { flag: opts.upsert ? 'w' : 'wx' });
     }

     /**
      * @param bucket - Bucket
      * @param filePath - Path inside the bucket
      * @returns File contents and content type, or null when missing
      */
     async read(bucket: Bucket, filePath: string): Promise<{ data: Buffer; contentType: string } | null> {
          try {
               const data = await fs.readFile(this.resolve(bucket, filePath));
               return { data, contentType: contentTypeOf(filePath) };
          } catch (err) {
               if ((err as NodeJS.ErrnoException).code === 'ENOENT' || (err as NodeJS.ErrnoException).code === 'EISDIR') return null;
               throw err;
          }
     }

     /**
      * Deletes files; missing files are ignored.
      *
      * @param bucket - Bucket
      * @param filePaths - Paths inside the bucket
      */
     async remove(bucket: Bucket, filePaths: string[]): Promise<void> {
          await Promise.all(filePaths.map((p) => fs.rm(this.resolve(bucket, p), { force: true })));
     }

     /**
      * Lists file names directly inside a folder.
      *
      * @param bucket - Bucket
      * @param folder - Folder inside the bucket
      * @returns File names, sorted
      */
     async list(bucket: Bucket, folder: string): Promise<string[]> {
          try {
               const entries = await fs.readdir(this.resolve(bucket, folder), { withFileTypes: true });
               return entries
                    .filter((e) => e.isFile())
                    .map((e) => e.name)
                    .sort();
          } catch (err) {
               if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
               throw err;
          }
     }
}

let storage: FileStorage | null = null;

/**
 * @returns The shared storage rooted at STORAGE_DIR (default ./storage)
 */
export function getStorage(): FileStorage {
     if (!storage) storage = new FileStorage(path.resolve(process.env.STORAGE_DIR || 'storage'));
     return storage;
}

/**
 * Builds the public URL of a file in a public bucket. The URL is relative to
 * the site so it keeps working behind any host name.
 *
 * @param bucket - Public bucket
 * @param filePath - Path inside the bucket
 * @returns URL path like /api/files/avatars/user-1/avatar.png
 */
export function publicFileUrl(bucket: PublicBucket, filePath: string): string {
     return `/api/files/${bucket}/${filePath.split('/').map(encodeURIComponent).join('/')}`;
}
