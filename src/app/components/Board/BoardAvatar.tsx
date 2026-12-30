'use client';

import { useMemo } from 'react';
import { ProjectAvatar, type ProjectAvatarProps } from '@/components/layout/nav-item';
import { useGetBoardAvatarsQuery, useGetMyBoardsQuery } from '@/app/store/apiSlice';
import { useDisplayUser } from '@/app/hooks/useDisplayUser';

/** Props of {@link BoardAvatar}. */
export interface BoardAvatarProps extends Pick<ProjectAvatarProps, 'size' | 'className'> {
     boardId: string;
     /** Name for the initials; read from the user's boards when omitted. */
     title?: string;
}

/**
 * Thumbnail of a project by the id of its board. All thumbnails on the screen share one request.
 */
export function BoardAvatar({ boardId, title, ...rest }: BoardAvatarProps) {
     const { currentUser } = useDisplayUser();
     const { data: boards } = useGetMyBoardsQuery(currentUser?.id ?? '', { skip: !currentUser?.id });
     const ids = useMemo(() => (boards ?? []).map((b) => b.id), [boards]);
     const { data: avatars } = useGetBoardAvatarsQuery(ids, { skip: ids.length === 0 });
     return <ProjectAvatar title={title ?? boards?.find((b) => b.id === boardId)?.title ?? ''} src={avatars?.[boardId]} {...rest} />;
}
