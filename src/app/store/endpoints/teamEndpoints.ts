import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { User } from '@/app/types/globalTypes';

/**
 * Board membership endpoints. A board's members are the members of its own
 * team (teams.board_id); standalone teams shared across boards were removed.
 *
 * @param builder - RTK Query endpoint builder
 * @returns Endpoint definitions
 */
export const teamEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     getTeamMembersByBoardId: builder.query<User[], string>({
          query: (args) => rpc('getTeamMembersByBoardId', args),
          providesTags: (result, _error, boardId) =>
               result ? [{ type: 'TeamMember' as const, id: boardId }, ...result.map((u) => ({ type: 'TeamMember' as const, id: u.id }))] : [{ type: 'TeamMember', id: boardId }],
     }),
});
