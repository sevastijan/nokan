import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '@/generated/prisma/client';

/**
 * The application's single Prisma client.
 *
 * Kept on globalThis so that Next.js hot reload in development does not open a
 * new connection pool on every change.
 */
const globalForDb = globalThis as unknown as { nokanDb?: PrismaClient };

/**
 * Creates a Prisma client for DATABASE_URL.
 *
 * @returns A new client with the node-postgres driver adapter.
 */
function createClient(): PrismaClient {
     const connectionString = process.env.DATABASE_URL;
     if (!connectionString) throw new Error('DATABASE_URL is not set');
     return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

/**
 * Returns the shared Prisma client, creating it on first use.
 *
 * @returns The Prisma client.
 */
export function getDb(): PrismaClient {
     if (!globalForDb.nokanDb) globalForDb.nokanDb = createClient();
     return globalForDb.nokanDb;
}

/**
 * Disconnects the shared client (tests and scripts).
 */
export async function closeDb(): Promise<void> {
     await globalForDb.nokanDb?.$disconnect();
     globalForDb.nokanDb = undefined;
}

export type Db = PrismaClient;

/** The client or the client of an open transaction: enough for helpers that only read and write rows. */
export type DbOrTx = PrismaClient | Prisma.TransactionClient;
