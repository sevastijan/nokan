import { boardProcedures } from './procedures/boards';
import { columnProcedures, taskProcedures } from './procedures/tasks';
import { teamProcedures, userProcedures } from './procedures/teams';
import { templateProcedures } from './procedures/templates';
import { submissionProcedures } from './procedures/submissions';
import { clientProcedures } from './procedures/clients';
import { wikiProcedures } from './procedures/wiki';
import { calendarProcedures } from './procedures/calendar';
import { chatProcedures } from './procedures/chat';
import { crmProcedures } from './procedures/crm';
import { commentProcedures, collaboratorProcedures, taskSnapshotProcedures, notificationProcedures, preferenceProcedures } from './procedures/taskExtras';

/**
 * Every procedure the browser can call, by name. Names match the RTK Query
 * endpoints they serve.
 */
export const procedures = {
     ...boardProcedures,
     ...columnProcedures,
     ...taskProcedures,
     ...collaboratorProcedures,
     ...commentProcedures,
     ...taskSnapshotProcedures,
     ...notificationProcedures,
     ...preferenceProcedures,
     ...teamProcedures,
     ...userProcedures,
     ...templateProcedures,
     ...submissionProcedures,
     ...clientProcedures,
     ...wikiProcedures,
     ...calendarProcedures,
     ...chatProcedures,
     ...crmProcedures,
};

/** Map of procedure name to procedure. */
export type ProcedureMap = typeof procedures;
/** Procedure name. */
export type ProcedureName = keyof ProcedureMap;
