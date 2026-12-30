'use client';

import { useState } from 'react';
import { Settings } from 'lucide-react';
import { ChatChannel, ChatChannelMember } from '@/app/store/endpoints/chatEndpoints';
import { useGetPinnedMessagesQuery } from '@/app/store/apiSlice';
import { Button, IconButton } from '@/components/ui';
import { channelTitle } from '@/lib/chat';
import { countNoun } from '@/lib/plural';
import ChannelSettingsModal from './ChannelSettingsModal';
import PinnedMessagesPanel from './PinnedMessagesPanel';

/** Props of {@link ChannelHeader}. */
interface ChannelHeaderProps {
     members: ChatChannelMember[];
     currentUserId: string;
     channel: ChatChannel | null;
}

/** Name of the open conversation, its pinned messages and, for a channel, its settings. */
const ChannelHeader = ({ members, currentUserId, channel }: ChannelHeaderProps) => {
     const [showSettings, setShowSettings] = useState(false);
     const [showPinned, setShowPinned] = useState(false);
     const { data: pinned = [] } = useGetPinnedMessagesQuery(channel?.id ?? '', { skip: !channel?.id });
     if (!channel) return null;

     const isDm = channel.type === 'dm';
     const info = isDm ? members.find((m) => m.user_id !== currentUserId)?.user?.email : channel.description || `Kanał, ${countNoun(members.length, 'osoba', 'osoby', 'osób')}`;

     return (
          <>
               <header className="flex shrink-0 items-center gap-2 border-b border-border px-5 pb-3 md:px-8 md:pt-5 md:pb-4">
                    <div className="min-w-0 flex-1">
                         <h2 className="truncate text-[20px] leading-[26px] font-semibold tracking-[-0.01em] text-fg">{channelTitle(channel, currentUserId)}</h2>
                         {info && <p className="truncate text-small text-fg-muted">{info}</p>}
                    </div>
                    {pinned.length > 0 && (
                         <Button variant="secondary" onClick={() => setShowPinned(true)}>
                              Przypięte {pinned.length}
                         </Button>
                    )}
                    {!isDm && <IconButton aria-label="Ustawienia kanału" icon={<Settings />} onClick={() => setShowSettings(true)} />}
               </header>
               {showPinned && <PinnedMessagesPanel channelId={channel.id} onClose={() => setShowPinned(false)} />}
               {showSettings && !isDm && <ChannelSettingsModal channel={channel} members={members} currentUserId={currentUserId} onClose={() => setShowSettings(false)} />}
          </>
     );
};

export default ChannelHeader;
