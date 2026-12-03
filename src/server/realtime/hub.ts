/**
 * Realtime hub: per-user event delivery to open SSE connections.
 *
 * Sources of events:
 *  - row changes announced by Postgres (`pg_notify('nokan_changes', ...)`,
 *    see migration 0004_realtime_notify), received on one LISTEN connection
 *    and routed to the users they concern;
 *  - presence (who has the app open) and typing indicators, which live only
 *    in memory.
 *
 * Nokan runs as one container, so the hub is in-process.
 *
 * @module server/realtime/hub
 */

import pg from 'pg';
import { getDb, type Db } from '@/server/db/client';

/** Event sent to the browser. */
export type RealtimeEvent =
     | { type: 'notification'; id: string; message: string }
     | { type: 'chat_message'; op: 'INSERT' | 'UPDATE' | 'DELETE'; id: string; channelId: string; parentId: string | null; userId: string; isDeleted: boolean; preview: string }
     | { type: 'chat_reaction'; messageId: string; channelId: string; parentId: string | null; userId: string }
     | { type: 'chat_membership'; op: 'INSERT' | 'DELETE'; channelId: string }
     | { type: 'typing'; channelId: string; userId: string; name: string }
     | { type: 'presence'; userIds: string[] };

/** A change as announced by the database trigger. */
export interface DbChange {
     table: 'notifications' | 'chat_messages' | 'chat_reactions' | 'chat_channel_members';
     op: 'INSERT' | 'UPDATE' | 'DELETE';
     row: Record<string, unknown>;
}

type Send = (event: RealtimeEvent) => void;

/** Postgres NOTIFY channel used by the trigger. */
export const PG_CHANNEL = 'nokan_changes';

/**
 * In-memory registry of connections, with presence.
 */
export class RealtimeHub {
     private readonly connections = new Map<string, Set<Send>>();

     /**
      * Registers a connection of a user; announces presence when the user comes online.
      *
      * @param userId - Connected user
      * @param send - Writes one event to the connection
      * @returns Disconnect function
      */
     connect(userId: string, send: Send): () => void {
          let set = this.connections.get(userId);
          const cameOnline = !set;
          if (!set) {
               set = new Set();
               this.connections.set(userId, set);
          }
          set.add(send);
          if (cameOnline) this.broadcastPresence();
          else send({ type: 'presence', userIds: this.onlineUserIds() });

          return () => {
               const current = this.connections.get(userId);
               if (!current) return;
               current.delete(send);
               if (current.size === 0) {
                    this.connections.delete(userId);
                    this.broadcastPresence();
               }
          };
     }

     /**
      * @returns Ids of users with at least one open connection
      */
     onlineUserIds(): string[] {
          return [...this.connections.keys()];
     }

     /**
      * Sends an event to every connection of the given users.
      *
      * @param userIds - Recipients
      * @param event - Event
      */
     deliver(userIds: Iterable<string>, event: RealtimeEvent): void {
          for (const id of new Set(userIds)) {
               for (const send of this.connections.get(id) ?? []) {
                    try {
                         send(event);
                    } catch {
                         // A broken connection is cleaned up by its own close handler
                    }
               }
          }
     }

     /**
      * Sends the current online list to everyone connected.
      */
     private broadcastPresence(): void {
          this.deliver(this.connections.keys(), { type: 'presence', userIds: this.onlineUserIds() });
     }
}

/**
 * Members of a chat channel.
 *
 * @param db - Prisma client
 * @param channelId - Channel
 * @returns User ids
 */
export async function channelMembers(db: Db, channelId: string): Promise<string[]> {
     const rows = await db.chat_channel_members.findMany({ where: { channel_id: channelId }, select: { user_id: true } });
     return rows.map((r) => r.user_id);
}

/**
 * Routes one database change to the users it concerns.
 *
 * @param hub - Hub to deliver through
 * @param db - Prisma client (for channel membership)
 * @param change - Change from the trigger
 */
export async function routeDbChange(hub: RealtimeHub, db: Db, change: DbChange): Promise<void> {
     const row = change.row;
     const str = (k: string) => (typeof row[k] === 'string' ? (row[k] as string) : '');
     switch (change.table) {
          case 'notifications':
               if (change.op === 'INSERT') hub.deliver([str('user_id')], { type: 'notification', id: str('id'), message: str('message') });
               return;
          case 'chat_messages': {
               const channelId = str('channel_id');
               hub.deliver(await channelMembers(db, channelId), {
                    type: 'chat_message',
                    op: change.op,
                    id: str('id'),
                    channelId,
                    parentId: str('parent_id') || null,
                    userId: str('user_id'),
                    isDeleted: row.is_deleted === true,
                    preview: str('content'),
               });
               return;
          }
          case 'chat_reactions': {
               const message = await db.chat_messages.findUnique({ where: { id: str('message_id') }, select: { channel_id: true, parent_id: true } });
               if (!message) return;
               hub.deliver(await channelMembers(db, message.channel_id), {
                    type: 'chat_reaction',
                    messageId: str('message_id'),
                    channelId: message.channel_id,
                    parentId: message.parent_id,
                    userId: str('user_id'),
               });
               return;
          }
          case 'chat_channel_members':
               if (change.op !== 'UPDATE') hub.deliver([str('user_id')], { type: 'chat_membership', op: change.op, channelId: str('channel_id') });
               return;
     }
}

/**
 * Keeps one LISTEN connection to Postgres and feeds changes to a handler,
 * reconnecting with backoff when the connection drops.
 */
export class DbChangeListener {
     private client: pg.Client | null = null;
     private stopped = false;
     private retryMs = 1000;
     private retryTimer: NodeJS.Timeout | null = null;

     /**
      * @param connectionString - Postgres URL
      * @param onChange - Handler of each change
      */
     constructor(
          private readonly connectionString: string,
          private readonly onChange: (change: DbChange) => void,
     ) {}

     /**
      * Connects and starts listening.
      */
     async start(): Promise<void> {
          this.stopped = false;
          const client = new pg.Client({ connectionString: this.connectionString });
          client.on('notification', (msg) => {
               if (msg.channel !== PG_CHANNEL || !msg.payload) return;
               try {
                    this.onChange(JSON.parse(msg.payload) as DbChange);
               } catch (err) {
                    console.error('[realtime] bad payload', err);
               }
          });
          client.on('error', (err) => {
               console.error('[realtime] listener error', err.message);
               this.scheduleReconnect(client);
          });
          client.on('end', () => this.scheduleReconnect(client));
          this.client = client;
          await client.connect();
          // stop() may have been called while connecting
          if (this.stopped || this.client !== client) {
               await client.end().catch(() => undefined);
               return;
          }
          await client.query(`LISTEN ${PG_CHANNEL}`);
          this.retryMs = 1000;
     }

     /**
      * Closes the connection for good.
      */
     async stop(): Promise<void> {
          this.stopped = true;
          if (this.retryTimer) clearTimeout(this.retryTimer);
          const client = this.client;
          this.client = null;
          await client?.end().catch(() => undefined);
     }

     /**
      * Schedules a new connection after the given client failed.
      *
      * @param failed - The client that failed
      */
     private scheduleReconnect(failed: pg.Client): void {
          if (this.stopped || this.client !== failed || this.retryTimer) return;
          this.client = null;
          const delay = this.retryMs;
          this.retryMs = Math.min(this.retryMs * 2, 30_000);
          this.retryTimer = setTimeout(() => {
               this.retryTimer = null;
               this.start().catch((err: Error) => {
                    console.error('[realtime] reconnect failed', err.message);
                    if (this.client) this.scheduleReconnect(this.client);
               });
          }, delay);
          this.retryTimer.unref();
     }
}

const globalRealtime = globalThis as unknown as { __nokanHub?: RealtimeHub; __nokanListener?: DbChangeListener };

/**
 * The process-wide hub; starts the database listener on first use.
 *
 * @returns Hub
 */
export function getHub(): RealtimeHub {
     if (!globalRealtime.__nokanHub) {
          const hub = new RealtimeHub();
          globalRealtime.__nokanHub = hub;
          const url = process.env.DATABASE_URL;
          if (url) {
               const listener = new DbChangeListener(url, (change) => {
                    routeDbChange(hub, getDb(), change).catch((err) => console.error('[realtime] routing failed', err));
               });
               globalRealtime.__nokanListener = listener;
               listener.start().catch((err: Error) => console.error('[realtime] could not start listener', err.message));
          }
     }
     return globalRealtime.__nokanHub;
}

/**
 * Stops the process-wide listener and forgets the hub (shutdown and tests).
 */
export async function stopRealtime(): Promise<void> {
     const listener = globalRealtime.__nokanListener;
     globalRealtime.__nokanListener = undefined;
     globalRealtime.__nokanHub = undefined;
     await listener?.stop();
}
