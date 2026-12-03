import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { Team, TeamMember, User } from '@/app/types/globalTypes';

export const teamEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     addTeam: builder.mutation<Team, { name: string; owner_id: string; board_id?: string; members: string[] }>({
          query: (args) => rpc('addTeam', args),
          invalidatesTags: (result) => [{ type: 'TeamsList', id: 'LIST' }, result ? { type: 'Team' as const, id: result.id } : null].filter(Boolean) as Array<{ type: string; id: string }>,
     }),

     deleteTeam: builder.mutation<{ id: string }, string>({
          query: (args) => rpc('deleteTeam', args),
          invalidatesTags: (_result, _error, id) => [
               { type: 'TeamsList', id: 'LIST' },
               { type: 'Team' as const, id },
          ],
     }),

     getTeams: builder.query<Team[], string>({
          query: (args) => rpc('getTeams', args),
          providesTags: (result) => (result ? [{ type: 'TeamsList', id: 'LIST' }, ...result.map((team) => ({ type: 'Team' as const, id: team.id }))] : [{ type: 'TeamsList', id: 'LIST' }]),
     }),

     getMyTeams: builder.query<Team[], string>({
          query: (args) => rpc('getMyTeams', args),
          providesTags: (result) => (result ? [{ type: 'TeamsList', id: 'LIST' }, ...result.map((t) => ({ type: 'Team' as const, id: t.id }))] : [{ type: 'TeamsList', id: 'LIST' }]),
     }),
     getTeamMembersByBoardId: builder.query<User[], string>({
          query: (args) => rpc('getTeamMembersByBoardId', args),
          providesTags: (result, _error, boardId) =>
               result ? [{ type: 'TeamMember' as const, id: boardId }, ...result.map((u) => ({ type: 'TeamMember' as const, id: u.id }))] : [{ type: 'TeamMember', id: boardId }],
     }),

     updateTeam: builder.mutation<
          Team,
          {
               id: string;
               name?: string;
               board_id?: string;
               members: string[];
               owner_id: string;
          }
     >({
          query: (args) => rpc('updateTeam', args),
          invalidatesTags: (result) => [{ type: 'TeamsList', id: 'LIST' }, result ? { type: 'Team' as const, id: result.id } : null].filter(Boolean) as Array<{ type: string; id: string }>,
     }),

     updateTeamBoards: builder.mutation<{ teamId: string; boardIds: string[] }, { teamId: string; boardIds: string[] }>({
          query: (args) => rpc('updateTeamBoards', args),
          invalidatesTags: (_res, _err, { teamId }) => [{ type: 'Team', id: teamId }],
     }),
});
