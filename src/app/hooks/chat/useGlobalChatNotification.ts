'use client';

import { useEffect, useRef } from 'react';
import { useDispatch } from 'react-redux';
import { subscribeRealtime } from '@/app/lib/realtime/client';
import { apiSlice } from '@/app/store/apiSlice';
import type { AppDispatch } from '@/app/store';

/**
 * Global listener of chat events (new messages, new channel memberships).
 * Runs at app root (ClientLayout) — not tied to any specific channel.
 *
 * Responsibilities:
 * 1. Show browser tab title + push notification when a new message arrives
 * 2. Invalidate ChatChannelList cache so unread badges update globally
 * 3. Detect new channel membership (e.g. someone creates a DM with you)
 *    and refresh the channel list so the conversation appears instantly
 */
export function useGlobalChatNotification(currentUserId: string | null) {
     const dispatch = useDispatch<AppDispatch>();
     const originalTitleRef = useRef('');
     const titleIntervalRef = useRef<NodeJS.Timeout | null>(null);
     const audioRef = useRef<HTMLAudioElement | null>(null);

     // Preload notification sound & unlock audio on first user interaction
     useEffect(() => {
          const audio = new Audio('/message-sound.mp3');
          audio.volume = 0.2;
          audio.preload = 'auto';
          audioRef.current = audio;

          const unlock = () => {
               audio.play()
                    .then(() => {
                         audio.pause();
                         audio.currentTime = 0;
                         // Only remove listeners after successful unlock
                         window.removeEventListener('click', unlock);
                         window.removeEventListener('keydown', unlock);
                    })
                    .catch(() => {
                         // Keep listeners — will retry on next interaction
                    });
          };
          window.addEventListener('click', unlock);
          window.addEventListener('keydown', unlock);

          return () => {
               window.removeEventListener('click', unlock);
               window.removeEventListener('keydown', unlock);
          };
     }, []);

     // Store original title
     useEffect(() => {
          originalTitleRef.current = document.title;
     }, []);

     // Reset title on focus
     useEffect(() => {
          const handleFocus = () => {
               if (titleIntervalRef.current) {
                    clearInterval(titleIntervalRef.current);
                    titleIntervalRef.current = null;
               }
               document.title = originalTitleRef.current;
          };
          window.addEventListener('focus', handleFocus);
          return () => {
               window.removeEventListener('focus', handleFocus);
               if (titleIntervalRef.current) clearInterval(titleIntervalRef.current);
          };
     }, []);

     useEffect(() => {
          if (!currentUserId) return;

          return subscribeRealtime((event) => {
               // New channel membership: someone created a DM with you or added you to a group
               if (event.type === 'chat_membership') {
                    if (event.op === 'INSERT') dispatch(apiSlice.util.invalidateTags([{ type: 'ChatChannelList', id: currentUserId }]));
                    return;
               }
               if (event.type !== 'chat_message' || event.op !== 'INSERT') return;
               // Skip own and deleted messages
               if (event.userId === currentUserId || event.isDeleted) return;

               // Invalidate channel list to update unread badges
               dispatch(apiSlice.util.invalidateTags([{ type: 'ChatChannelList', id: currentUserId }]));

               // Show notifications only when tab is not focused
               if (document.hasFocus()) return;
               const content = event.preview;
               const preview = content.length > 80 ? content.slice(0, 80) + '...' : content;

               if (audioRef.current) {
                    audioRef.current.currentTime = 0;
                    audioRef.current.play().catch(() => {});
               }

               if (!titleIntervalRef.current) {
                    let flash = true;
                    titleIntervalRef.current = setInterval(() => {
                         document.title = flash ? originalTitleRef.current : 'Nowa wiadomość!';
                         flash = !flash;
                    }, 1500);
                    document.title = 'Nowa wiadomość!';
               }

               try {
                    if ('Notification' in window && Notification.permission === 'granted') {
                         new Notification('Nowa wiadomość', { body: preview, icon: '/icon-192x192.png', tag: `chat-${event.id}` });
                    }
               } catch {
                    // Notification API not available
               }
          });
     }, [currentUserId, dispatch]);
}
