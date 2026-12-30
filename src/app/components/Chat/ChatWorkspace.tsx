'use client';

import { useEffect, useMemo, useState } from 'react';
import { useGetUserChannelsQuery } from '@/app/store/apiSlice';
import { useChat } from '@/app/context/ChatContext';
import { useCurrentUser } from '@/app/hooks/useCurrentUser';
import { useSelectionParam } from '@/app/hooks/useSelectionParam';
import { ListGroup, ListRow, ListSheet, ListTitle, SheetEmpty, SheetLoading } from '@/components/layout';
import { Button } from '@/components/ui';
import type { ChatChannel } from '@/app/store/endpoints/chatEndpoints';
import { channelPreview, channelTitle, chatTime, groupChannels } from '@/lib/chat';
import CreateChannelModal from './ChannelList/CreateChannelModal';
import ChannelView from './ChannelView/ChannelView';
import ThreadPanel from './ThreadView/ThreadPanel';

/** "Czat": conversations that wait for an answer on top, the open one beside the list. */
export function ChatWorkspace() {
     const { currentUser } = useCurrentUser();
     const userId = currentUser?.id ?? '';
     const { selected, select, close } = useSelectionParam('channel');
     const { selectedChannelId, selectChannel, threadParentId } = useChat();
     const { data: channels = [], isLoading, isUninitialized } = useGetUserChannelsQuery(userId, { skip: !userId, pollingInterval: 10_000 });
     const [creating, setCreating] = useState(false);
     // Opening a conversation marks it as read; it keeps its place in the list until another one is opened
     const [pinnedId, setPinnedId] = useState<string | null>(null);

     const groups = useMemo(() => {
          const { waiting, rest } = groupChannels(channels, userId);
          const pinned = rest.find((c) => c.id === pinnedId);
          return pinned ? { waiting: [pinned, ...waiting], rest: rest.filter((c) => c !== pinned) } : { waiting, rest };
     }, [channels, userId, pinnedId]);

     // The address says which conversation is open; the store passes it on to the message components
     useEffect(() => {
          if (selected !== selectedChannelId) selectChannel(selected);
     }, [selected, selectedChannelId, selectChannel]);

     const open = (channel: ChatChannel) => {
          setPinnedId((channel.unread_count ?? 0) > 0 ? channel.id : null);
          select(channel.id);
     };

     const row = (channel: ChatChannel, waiting: boolean) => (
          <ListRow
               key={channel.id}
               title={channelTitle(channel, userId)}
               subtitle={channelPreview(channel, userId)}
               time={channel.last_message ? chatTime(channel.last_message.created_at) : undefined}
               waiting={waiting}
               selected={selected === channel.id}
               onSelect={() => open(channel)}
          />
     );

     const loading = isLoading || isUninitialized;
     const known = channels.some((c) => c.id === selected);

     return (
          <>
               <ListSheet
                    sheetKey={selected}
                    narrow
                    label="Rozmowy"
                    backLabel="Czat"
                    loading={loading}
                    open={!!selected}
                    onBack={close}
                    header={
                         <ListTitle
                              aside={
                                   <Button variant="primary" onClick={() => setCreating(true)}>
                                        Nowa rozmowa
                                   </Button>
                              }
                         >
                              Czat
                         </ListTitle>
                    }
                    sheet={
                         loading ? (
                              <SheetLoading />
                         ) : selected && known && selectedChannelId === selected ? (
                              <div className="flex min-h-0 flex-1">
                                   <div className={threadParentId ? 'hidden min-w-0 flex-1 flex-col xl:flex' : 'flex min-w-0 flex-1 flex-col'}>
                                        <ChannelView key={selected} />
                                   </div>
                                   {threadParentId && (
                                        <aside className="flex min-w-0 flex-1 flex-col border-border xl:w-[380px] xl:flex-none xl:border-l">
                                             <ThreadPanel />
                                        </aside>
                                   )}
                              </div>
                         ) : (
                              <SheetEmpty title={selected && !known ? 'Nie ma takiej rozmowy' : channels.length === 0 ? 'Nie masz jeszcze rozmów' : 'Wybierz rozmowę'}>
                                   {channels.length === 0 ? 'Zacznij od „Nowa rozmowa”.' : 'Na górze listy są te, które czekają na Twoją odpowiedź.'}
                              </SheetEmpty>
                         )
                    }
               >
                    {groups.waiting.length > 0 && (
                         <ListGroup title="Czeka na odpowiedź" count={groups.waiting.length}>
                              {groups.waiting.map((channel) => row(channel, true))}
                         </ListGroup>
                    )}
                    {groups.rest.length > 0 && <ListGroup title="Pozostałe">{groups.rest.map((channel) => row(channel, false))}</ListGroup>}
                    {channels.length === 0 && <p className="px-5 py-8 text-fg-muted md:px-3">Brak rozmów.</p>}
               </ListSheet>
               {creating && <CreateChannelModal onClose={() => setCreating(false)} />}
          </>
     );
}
