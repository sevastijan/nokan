/**
 * Main API slice using Redux Toolkit Query (RTK Query).
 * Endpoints call server procedures through POST /api/rpc/<name> (see rpcBaseQuery).
 * Includes chat + chat management endpoints.
 */
import { createApi } from '@reduxjs/toolkit/query/react';
import { rpcBaseQuery } from './rpcBaseQuery';
import { boardEndpoints } from './endpoints/boardEndpoints';
import { columnEndpoints } from './endpoints/columnEndpoints';
import { taskEndpoints } from './endpoints/taskEndpoints';
import { teamEndpoints } from './endpoints/teamEndpoints';
import { notificationEndpoints } from './endpoints/notificationEndpoints';
import { userEndpoints } from './endpoints/userEndpoints';
import { templateEndpoints } from './endpoints/templateEndpoints';
import { preferencesEndpoints } from './endpoints/preferencesEndpoints';
import { collaboratorEndpoints } from './endpoints/collaboratorEndpoints';
import { apiTokenEndpoints } from './endpoints/apiTokenEndpoints';
import { taskSnapshotEndpoints } from './endpoints/taskSnapshotEndpoints';
import { chatEndpoints } from './endpoints/chatEndpoints';
import { crmEndpoints } from './endpoints/crmEndpoints';
import { slackEndpoints } from './endpoints/slackEndpoints';
import { wikiEndpoints } from './endpoints/wikiEndpoints';
import { invitationEndpoints } from './endpoints/invitationEndpoints';
import { testingEndpoints } from './endpoints/testingEndpoints';
import { dashboardEndpoints } from './endpoints/dashboardEndpoints';

/**
 * UserRole type in your application.
 */
export type UserRole = 'OWNER' | 'PROJECT_MANAGER' | 'MEMBER' | 'TESTER';

/**
 * The main API slice using RTK Query with the RPC base query.
 */
export const apiSlice = createApi({
     reducerPath: 'api',
     baseQuery: rpcBaseQuery,
     // A tab opened again shows its last data at once and refreshes them in the background
     keepUnusedDataFor: 600,
     refetchOnMountOrArgChange: 30,
     tagTypes: [
          'Board',
          'BoardOrder',
          'Column',
          'Task',
          'TeamMember',
          'UserRole',
          'TasksWithDates',
          'Notification',
          'NotificationPreferences',
          'Boards',
          'Tasks',
          'Priority',
          'User',
          'TaskCollaborators',
          'BoardMember',
          'CurrentUser',
          'BoardNotes',
          'ApiToken',
          'UserTasks',
          'TaskSnapshot',
          'ChatChannel',
          'ChatChannelList',
          'ChatMessages',
          'ChatMembers',
          'CrmCompany',
          'CrmContact',
          'CrmDeal',
          'CrmDealPartner',
          'CrmActivity',
          'CrmExchangeRate',
          'CrmDealSource',
          'AppSettings',
          'SlackIntegration',
          'WikiPage',
          'BoardInvitation',
          'TestRun',
     ],
     endpoints: (builder) => ({
          ...boardEndpoints(builder),
          ...dashboardEndpoints(builder),
          ...columnEndpoints(builder),
          ...taskEndpoints(builder),
          ...teamEndpoints(builder),
          ...notificationEndpoints(builder),
          ...userEndpoints(builder),
          ...templateEndpoints(builder),
          ...preferencesEndpoints(builder),
          ...collaboratorEndpoints(builder),
          ...apiTokenEndpoints(builder),
          ...taskSnapshotEndpoints(builder),
          ...chatEndpoints(builder),
          ...crmEndpoints(builder),
          ...slackEndpoints(builder),
          ...wikiEndpoints(builder),
          ...invitationEndpoints(builder),
          ...testingEndpoints(builder),
     }),
});

/**
 * Export hooks for each endpoint.
 */
export const {
     useAddBoardMutation,
     useAddBoardTemplateMutation,
     useAddColumnMutation,
     useAddNotificationMutation,
     useAddStarterTaskMutation,
     useAddTaskMutation,
     useCreateBoardFromTemplateMutation,
     useDeleteNotificationMutation,
     useGetBoardQuery,
     useGetCurrentUserQuery,
     useGetMyBoardsQuery,
     useGetNotificationsQuery,
     useGetTaskByIdQuery,
     useGetTasksWithDatesQuery,
     useGetTeamMembersByBoardIdQuery,
     useGetUserRoleQuery,
     useMarkNotificationReadMutation,
     useRemoveBoardMutation,
     useRemoveColumnMutation,
     useRemoveTaskMutation,
     useUpdateBoardTitleMutation,
     useUpdateBoardKeyMutation,
     useUpdateColumnOrderMutation,
     useUpdateColumnTitleMutation,
     useUpdateTaskMutation,
     useUpdateTaskCompletionMutation,
     useUpdateTaskDatesMutation,
     useUploadAttachmentMutation,
     useGetAllBoardsQuery,
     useGetPrioritiesQuery,
     useGetAllUsersQuery,
     useSetUserRoleMutation,
     useGetNotificationPreferencesQuery,
     useUpdateNotificationPreferencesMutation,
     useGetTaskCollaboratorsQuery,
     useAddTaskCollaboratorMutation,
     useRemoveTaskCollaboratorMutation,
     useUpdateTaskCollaboratorsMutation,
     useAddMemberToBoardMutation,
     useGetBoardMembersQuery,
     useRemoveMemberFromBoardMutation,
     useUpdateUserMutation,
     useGetBoardNotesQuery,
     useSaveBoardNotesMutation,
     useGetBoardOrderQuery,
     useSaveBoardOrderMutation,
     useGetFavoriteBoardsQuery,
     useGetBoardAvatarsQuery,
     useToggleBoardFavoriteMutation,
     useReorderFavoriteBoardsMutation,
     // Subtask hooks
     useGetSubtasksQuery,
     useAddSubtaskMutation,
     useUpdateSubtaskCompletionMutation,
     useRemoveSubtaskMutation,
     useReorderSubtasksMutation,
     useUpdateTaskTypeMutation,
     // API Token hooks
     useGetApiTokensQuery,
     useCreateApiTokenMutation,
     useUpdateApiTokenMutation,
     useRevokeApiTokenMutation,
     // User Tasks hook
     useGetUserTasksQuery,
     // Dashboard overview hook
     useGetDashboardOverviewQuery,
     // Task Snapshot hooks
     useGetTaskSnapshotsQuery,
     useRestoreTaskSnapshotMutation,
     // Chat hooks
     useGetUserChannelsQuery,
     useGetChannelMessagesQuery,
     useGetThreadMessagesQuery,
     useGetChannelMembersQuery,
     useCreateDmChannelMutation,
     useCreateGroupChannelMutation,
     useSendMessageMutation,
     useEditMessageMutation,
     useDeleteMessageMutation,
     useToggleReactionMutation,
     useMarkChannelReadMutation,
     useAddChannelMemberMutation,
     useRemoveChannelMemberMutation,
     // Chat management hooks
     useRenameChannelMutation,
     usePinMessageMutation,
     useUnpinMessageMutation,
     useGetPinnedMessagesQuery,
     // CRM hooks
     useGetCrmCompaniesQuery,
     useGetCrmCompanyByIdQuery,
     useCreateCrmCompanyMutation,
     useUpdateCrmCompanyMutation,
     useDeleteCrmCompanyMutation,
     useGetCrmContactsByCompanyQuery,
     useCreateCrmContactMutation,
     useUpdateCrmContactMutation,
     useDeleteCrmContactMutation,
     useGetCrmDealsQuery,
     useGetCrmDealByIdQuery,
     useCreateCrmDealMutation,
     useUpdateCrmDealMutation,
     useDeleteCrmDealMutation,
     useGetCrmDealPartnersQuery,
     useAddCrmDealPartnerMutation,
     useRemoveCrmDealPartnerMutation,
     useGetCrmActivitiesQuery,
     useCreateCrmActivityMutation,
     useDeleteCrmActivityMutation,
     useLogCrmContactMutation,
     useUndoCrmContactMutation,
     useLinkCrmDealToBoardMutation,
     useSetCrmDealContactsMutation,
     useGetCrmExchangeRatesQuery,
     useGetCrmDealSourcesQuery,
     useAddCrmDealSourceMutation,
     // Slack hooks
     useGetAppSettingsQuery,
     useSaveAppSettingMutation,
     useGetSlackIntegrationQuery,
     useDisconnectSlackMutation,
     // Wiki hooks
     useGetWikiPagesQuery,
     useGetWikiBoardPagesQuery,
     useGetAllWikiPagesQuery,
     useGetWikiPageByIdQuery,
     useCreateWikiPageMutation,
     useCreateWikiBoardPageMutation,
     useUpdateWikiPageMutation,
     useDeleteWikiPageMutation,
     useReorderWikiPagesMutation,
     useGetWikiCommentsQuery,
     useCreateWikiCommentMutation,
     useDeleteWikiCommentMutation,
     useResolveWikiThreadMutation,
     useSetWikiPageSharingMutation,
     useGetWikiShareSettingsQuery,
     useSendWikiShareLinkMutation,
     // Invitation hooks
     useSendBoardInvitationMutation,
     useGetBoardInvitationsQuery,
     useCancelBoardInvitationMutation,
     // Manual tests
     useGetTestOverviewQuery,
     useGetTestRunQuery,
     useImportTestScenariosMutation,
     useCreateTestRunMutation,
     useUpdateTestRunMutation,
     useDeleteTestRunMutation,
     useCreateTaskFromTestResultMutation,
     useGetMyTestRunsQuery,
     useGetMyTestRunQuery,
     useSaveTestResultMutation,
     useAddTestImageMutation,
     useRemoveTestImageMutation,
} = apiSlice;
