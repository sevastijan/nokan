import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { getSupabase } from '@/app/lib/supabase';
import { User } from '@/app/types/globalTypes';

interface RawUser {
     id: string;
     name: string;
     email: string;
     image?: string;
     role?: string;
     created_at?: string;
     custom_name?: string;
     custom_image?: string;
}

/**
 * Board membership endpoints. A board's members are the members of its own
 * team (teams.board_id); standalone teams shared across boards were removed.
 *
 * @param builder - RTK Query endpoint builder
 * @returns Endpoint definitions
 */
export const teamEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     getTeamMembersByBoardId: builder.query<User[], string>({
          async queryFn(boardId) {
               try {
                    const { data: boardTeamsData, error: btErr } = await getSupabase().from('teams').select('id').eq('board_id', boardId);
                    if (btErr) throw btErr;
                    const boardTeams = boardTeamsData ?? [];

                    const teamIds = boardTeams.map((t) => t.id);
                    if (teamIds.length === 0) {
                         return { data: [] };
                    }

                    const { data: rawData, error: mErr } = await getSupabase()
                         .from('team_members')
                         .select('user:users!team_members_user_id_fkey(id,name,email,image,custom_name,custom_image,role,created_at)')
                         .in('team_id', teamIds);
                    if (mErr) throw mErr;

                    const raw = rawData ?? [];

                    const map = new Map<string, User>();
                    raw.forEach((r: { user?: RawUser | RawUser[] }) => {
                         const userValue = r.user;
                         const u = Array.isArray(userValue) ? (userValue[0] as RawUser) : (userValue as RawUser);
                         if (u && !map.has(u.id)) {
                              map.set(u.id, {
                                   id: u.id,
                                   name: u.name,
                                   email: u.email,
                                   image: u.image,
                                   custom_name: u.custom_name,
                                   custom_image: u.custom_image,
                                   role: u.role as 'OWNER' | 'PROJECT_MANAGER' | 'MEMBER' | undefined,
                                   created_at: u.created_at,
                              });
                         }
                    });

                    return { data: Array.from(map.values()) };
               } catch (err) {
                    const error = err as Error;
                    console.error('[apiSlice.getTeamMembersByBoardId] error:', error);
                    return { error: { status: 'CUSTOM_ERROR', error: error.message } };
               }
          },
          providesTags: (result, _error, boardId) =>
               result ? [{ type: 'TeamMember' as const, id: boardId }, ...result.map((u) => ({ type: 'TeamMember' as const, id: u.id }))] : [{ type: 'TeamMember', id: boardId }],
     }),
});
