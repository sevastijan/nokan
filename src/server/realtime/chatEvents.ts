/**
 * In-process chat event bus. Procedures publish after a change; the SSE route
 * forwards events to the members of the channel. Nokan runs as a single
 * container, so an in-memory emitter is enough; swap for LISTEN/NOTIFY if it
 * ever scales out.
 *
 * @module server/realtime/chatEvents
 */

import { EventEmitter } from 'node:events';
import type { ChatMessage } from '@/app/store/endpoints/chatEndpoints';

/** Something changed in a channel. */
export type ChatEvent =
     | { type: 'message_created'; channelId: string; message: ChatMessage }
     | { type: 'message_updated'; channelId: string; message: ChatMessage }
     | { type: 'reactions_changed'; channelId: string; messageId: string }
     | { type: 'channel_created'; channelId: string; userIds: string[] }
     | { type: 'channel_updated'; channelId: string }
     | { type: 'members_changed'; channelId: string; userIds: string[] }
     | { type: 'typing'; channelId: string; userId: string; name: string };

const globalBus = globalThis as unknown as { __nokanChatBus?: EventEmitter };
const bus = globalBus.__nokanChatBus ?? (globalBus.__nokanChatBus = new EventEmitter().setMaxListeners(0));

/**
 * Publishes a chat event to every subscriber in this process.
 *
 * @param event - The change.
 */
export function publishChatEvent(event: ChatEvent): void {
     bus.emit('event', event);
}

/**
 * Subscribes to chat events.
 *
 * @param listener - Called for each event.
 * @returns Unsubscribe function.
 */
export function subscribeChatEvents(listener: (event: ChatEvent) => void): () => void {
     bus.on('event', listener);
     return () => bus.off('event', listener);
}
