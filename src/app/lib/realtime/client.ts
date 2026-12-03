'use client';

/**
 * Browser side of realtime: one shared EventSource on /api/realtime for the
 * whole tab, fanned out to any number of listeners. The connection opens with
 * the first listener and closes with the last; EventSource reconnects by itself.
 *
 * @module app/lib/realtime/client
 */

import type { RealtimeEvent } from '@/server/realtime/hub';

export type { RealtimeEvent };

type Listener = (event: RealtimeEvent) => void;

const listeners = new Set<Listener>();
let source: EventSource | null = null;
let lastPresence: RealtimeEvent | null = null;

/**
 * Opens the shared connection if it is not open yet.
 */
function ensureOpen(): void {
     if (source || typeof window === 'undefined' || typeof EventSource === 'undefined') return;
     source = new EventSource('/api/realtime');
     source.onmessage = (msg) => {
          let event: RealtimeEvent;
          try {
               event = JSON.parse(msg.data) as RealtimeEvent;
          } catch {
               return;
          }
          if (event.type === 'presence') lastPresence = event;
          for (const listener of [...listeners]) listener(event);
     };
}

/**
 * Subscribes to realtime events.
 *
 * @param listener - Called for every event
 * @returns Unsubscribe function
 */
export function subscribeRealtime(listener: Listener): () => void {
     listeners.add(listener);
     ensureOpen();
     // A late subscriber still learns who is online
     if (lastPresence) listener(lastPresence);
     return () => {
          listeners.delete(listener);
          if (listeners.size === 0 && source) {
               source.close();
               source = null;
               lastPresence = null;
          }
     };
}

/**
 * Tells other members of a channel that the current user is typing.
 *
 * @param channelId - Channel id, or "thread:<parentId>"
 * @param name - Display name to show
 */
export function sendTypingSignal(channelId: string, name: string): void {
     fetch('/api/realtime/typing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channelId, name }),
          keepalive: true,
     }).catch(() => undefined);
}
