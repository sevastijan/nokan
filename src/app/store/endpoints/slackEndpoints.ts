import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import type { SlackIntegrationPublic } from '@/app/types/slackTypes';

export const slackEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({

  getAppSettings: builder.query<Record<string, string>, void>({
    async queryFn() {
      try {
        const res = await fetch('/api/app-settings');
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Failed to load settings');
        return { data: body.settings as Record<string, string> };
      } catch (err) {
        return { error: { status: 'CUSTOM_ERROR' as const, error: (err as Error).message } };
      }
    },
    providesTags: [{ type: 'AppSettings' as const, id: 'LIST' }],
  }),

  saveAppSetting: builder.mutation<void, { key: string; value: string }>({
    async queryFn({ key, value }) {
      try {
        const res = await fetch('/api/app-settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, value }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Failed to save setting');
        }
        return { data: undefined };
      } catch (err) {
        return { error: { status: 'CUSTOM_ERROR' as const, error: (err as Error).message } };
      }
    },
    invalidatesTags: [{ type: 'AppSettings' as const, id: 'LIST' }],
  }),

  getSlackIntegration: builder.query<SlackIntegrationPublic | null, string>({
    async queryFn(boardId) {
      try {
        const res = await fetch(`/api/slack/integration?boardId=${encodeURIComponent(boardId)}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Failed to load Slack integration');
        return { data: (body.integration as SlackIntegrationPublic | null) ?? null };
      } catch (err) {
        return { error: { status: 'CUSTOM_ERROR' as const, error: (err as Error).message } };
      }
    },
    providesTags: (_r, _e, boardId) => [{ type: 'SlackIntegration' as const, id: boardId }],
  }),

  disconnectSlack: builder.mutation<void, string>({
    async queryFn(boardId) {
      try {
        const res = await fetch(`/api/slack/disconnect?boardId=${boardId}`, { method: 'DELETE' });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || 'Disconnect failed');
        }
        return { data: undefined };
      } catch (err) {
        return { error: { status: 'CUSTOM_ERROR' as const, error: (err as Error).message } };
      }
    },
    invalidatesTags: (_r, _e, boardId) => [{ type: 'SlackIntegration' as const, id: boardId }],
  }),
});
