import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { User } from '@/app/types/globalTypes';
import { UserRole } from '../apiSlice';

const VALID_ROLES: UserRole[] = ['OWNER', 'PROJECT_MANAGER', 'MEMBER', 'CLIENT'];
const DEFAULT_ROLE: UserRole = 'MEMBER';

/**
 * Type guard to validate if a value is a valid UserRole
 * @param role - The role to validate
 * @returns True if the role is valid
 */
const isValidUserRole = (role: unknown): role is UserRole => {
     return typeof role === 'string' && VALID_ROLES.includes(role as UserRole);
};

export const userEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     /**
      * Gets or creates the current user from the session
      * @param session - Next-auth session object
      * @returns User object with all fields including custom_name and custom_image
      */
     getCurrentUser: builder.query<User, { user?: { id?: string; email?: string | null; name?: string | null; image?: string | null } }>({
          query: (args) => rpc('getCurrentUser', args),
          providesTags: (_result, _error, session) => {
               const email = session?.user?.email;
               return email ? [{ type: 'UserRole', id: email }, 'CurrentUser'] : ['CurrentUser'];
          },
     }),

     /**
      * Gets the role of a user by their email
      * @param email - User's email address
      * @returns UserRole enum value
      */
     getUserRole: builder.query<UserRole, string>({
          query: (args) => rpc('getUserRole', args),
          providesTags: (_result, _error, email) => {
               const trimmedEmail = email?.trim();
               return trimmedEmail ? [{ type: 'UserRole', id: trimmedEmail }] : [];
          },
     }),

     /**
      * Gets all users in the system
      * @returns Array of User objects
      */
     getAllUsers: builder.query<User[], void>({
          query: () => rpc('getAllUsers', undefined),
          providesTags: (result) => (result ? [...result.map((user) => ({ type: 'User' as const, id: user.id })), { type: 'User' as const, id: 'LIST' }] : [{ type: 'User' as const, id: 'LIST' }]),
     }),

     /**
      * Updates a user's role
      * @param userId - The user's ID
      * @param role - The new role to assign
      */
     setUserRole: builder.mutation<null, { userId: string; role: UserRole }>({
          async queryFn({ userId, role }) {
               if (!isValidUserRole(role)) {
                    return { error: { status: 'VALIDATION_ERROR', error: `Invalid role: ${role}` } };
               }

               try {
                    const res = await fetch(`/api/users/${encodeURIComponent(userId)}/role`, {
                         method: 'PUT',
                         headers: { 'Content-Type': 'application/json' },
                         body: JSON.stringify({ role }),
                    });
                    if (!res.ok) {
                         const body = await res.json().catch(() => ({}));
                         throw new Error(body.error || 'Failed to update role');
                    }
                    return { data: null };
               } catch (error) {
                    const message = error instanceof Error ? error.message : 'Unknown error';
                    console.error('[setUserRole] Error:', message);
                    return { error: { status: 'UPDATE_ERROR', error: message } };
               }
          },
          invalidatesTags: [{ type: 'User' as const, id: 'LIST' }],
     }),

     /**
      * Updates user's custom name and/or custom avatar
      * Custom values take priority over OAuth values in the UI
      * @param userId - The user's ID
      * @param updates - Object containing custom_name and/or custom_image
      * @returns Updated User object
      */
     updateUser: builder.mutation<User, { userId: string; updates: { custom_name?: string | null; custom_image?: string | null } }>({
          query: (args) => rpc('updateUser', args),
          invalidatesTags: (result, error, { userId }) => [
               { type: 'User', id: userId },
               { type: 'User', id: 'LIST' },
               'CurrentUser', // Invalidate getCurrentUser to refresh the cache
          ],
     }),
});
