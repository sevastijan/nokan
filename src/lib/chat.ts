import type { ChatChannel } from '@/app/store/endpoints/chatEndpoints';
import { getUserDisplayName } from '@/app/components/Chat/utils';

/**
 * Name of a conversation: the other person, or the channel.
 *
 * @param channel - Conversation with its members.
 * @param userId - The signed-in user.
 * @returns Name to show.
 */
export function channelTitle(channel: ChatChannel, userId: string): string {
     if (channel.type === 'group') return channel.name || 'Kanał bez nazwy';
     return getUserDisplayName(channel.members?.find((m) => m.user_id !== userId)?.user);
}

/**
 * Whether the user should answer: something is unread, or a person wrote last in a private conversation.
 *
 * @param channel - Conversation with its last message.
 * @param userId - The signed-in user.
 * @returns Whether the conversation waits for the user.
 */
export function awaitsReply(channel: ChatChannel, userId: string): boolean {
     if ((channel.unread_count ?? 0) > 0) return true;
     const last = channel.last_message;
     return channel.type === 'dm' && !!last && !last.is_deleted && last.user_id !== userId;
}

/**
 * Splits conversations into the ones to answer and the rest, newest first.
 *
 * @param channels - Conversations of the user.
 * @param userId - The signed-in user.
 * @returns Both groups.
 */
export function groupChannels(channels: ChatChannel[], userId: string): { waiting: ChatChannel[]; rest: ChatChannel[] } {
     const time = (c: ChatChannel) => c.last_message?.created_at ?? c.created_at;
     const sorted = [...channels].sort((a, b) => time(b).localeCompare(time(a)));
     return { waiting: sorted.filter((c) => awaitsReply(c, userId)), rest: sorted.filter((c) => !awaitsReply(c, userId)) };
}

/**
 * Last message as one line; in a channel it starts with the author.
 *
 * @param channel - Conversation.
 * @param userId - The signed-in user.
 * @returns Preview text.
 */
export function channelPreview(channel: ChatChannel, userId: string): string {
     const last = channel.last_message;
     if (!last) return 'Brak wiadomości';
     const text = last.is_deleted ? 'Wiadomość usunięta' : last.content.replace(/\s+/g, ' ').trim();
     if (last.user_id === userId) return `Ty: ${text}`;
     return channel.type === 'group' ? `${getUserDisplayName(last.user)}: ${text}` : text;
}

/**
 * Short time of the last message: hour today, then "wczoraj", weekday, date.
 *
 * @param iso - Time of the message.
 * @param now - Current time.
 * @returns Label for a list row.
 */
export function chatTime(iso: string, now: Date = new Date()): string {
     const date = new Date(iso);
     const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
     const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
     if (days <= 0) return date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
     if (days === 1) return 'wczoraj';
     if (days < 7) return date.toLocaleDateString('pl-PL', { weekday: 'short' }).replace('.', '');
     return date.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
}
