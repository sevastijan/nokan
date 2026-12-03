/**
 * Promise helpers over the RPC API for components that are not RTK Query hooks.
 *
 * @module lib/api
 */

import { callRpc } from '@/app/store/rpcBaseQuery';
import type { Priority, User } from '@/app/types/globalTypes';

/** @returns Board templates with their columns, built-in first. */
export const getBoardTemplates = () => callRpc('getBoardTemplates', undefined);

/**
 * @param templateId - Custom template to delete.
 */
export const deleteBoardTemplate = async (templateId: string): Promise<void> => {
     await callRpc('deleteBoardTemplate', templateId);
};

/** @returns Workspace priorities in display order. */
export const getPriorities = () => callRpc('getPriorities', undefined);

/**
 * @param label - Name.
 * @param color - Hex colour.
 * @returns The new priority.
 */
export const addPriority = async (label: string, color: string): Promise<Priority> => (await callRpc('addPriority', { label, color })) as Priority;

/**
 * @param id - Priority.
 * @param label - Name.
 * @param color - Hex colour.
 * @returns The updated priority.
 */
export const updatePriority = async (id: string, label: string, color: string): Promise<Priority> => (await callRpc('updatePriority', { id, label, color })) as Priority;

/**
 * @param id - Priority to delete.
 */
export const deletePriority = async (id: string): Promise<void> => {
     await callRpc('deletePriority', { id });
};

/** @returns The signed-in user's row (accounts are created at sign-in). */
export const fetchCurrentUser = async (): Promise<User | null> => {
     try {
          return await callRpc('getCurrentUser', {});
     } catch (err) {
          console.error('fetchCurrentUser error:', err);
          return null;
     }
};
