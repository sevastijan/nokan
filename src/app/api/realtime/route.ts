/**
 * GET /api/realtime: Server-Sent Events stream of the signed-in user's
 * realtime events (notifications, chat changes, typing, presence).
 *
 * @module app/api/realtime
 */

import { getCurrentUser, isTester } from '@/server/auth/current-user';
import { getHub, type RealtimeEvent } from '@/server/realtime/hub';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Keep-alive interval; proxies close idle connections after ~60 s. */
const HEARTBEAT_MS = 25_000;

/**
 * @param request - Incoming request (closed by the browser to end the stream)
 * @returns SSE response
 */
export async function GET(request: Request) {
     const user = await getCurrentUser();
     if (!user) return new Response('Unauthorized', { status: 401 });
     if (isTester(user)) return new Response('Forbidden', { status: 403 });

     const encoder = new TextEncoder();
     let cleanup = () => {};
     const stream = new ReadableStream<Uint8Array>({
          start(controller) {
               const write = (chunk: string) => {
                    try {
                         controller.enqueue(encoder.encode(chunk));
                    } catch {
                         cleanup();
                    }
               };
               write('retry: 3000\n\n');
               const disconnect = getHub().connect(user.id, (event: RealtimeEvent) => write(`data: ${JSON.stringify(event)}\n\n`));
               const heartbeat = setInterval(() => write(': ping\n\n'), HEARTBEAT_MS);
               cleanup = () => {
                    clearInterval(heartbeat);
                    disconnect();
                    cleanup = () => {};
                    try {
                         controller.close();
                    } catch {
                         // Already closed
                    }
               };
               request.signal.addEventListener('abort', () => cleanup());
          },
          cancel() {
               cleanup();
          },
     });

     return new Response(stream, {
          headers: {
               'Content-Type': 'text/event-stream; charset=utf-8',
               'Cache-Control': 'no-cache, no-transform',
               Connection: 'keep-alive',
               'X-Accel-Buffering': 'no',
          },
     });
}
