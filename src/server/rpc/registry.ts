import { boardProcedures } from './procedures/boards';
import { columnProcedures, taskProcedures } from './procedures/tasks';
import { teamProcedures, userProcedures } from './procedures/teams';
import { templateProcedures } from './procedures/templates';
import { wikiProcedures } from './procedures/wiki';
import { calendarProcedures } from './procedures/calendar';
import { chatProcedures } from './procedures/chat';
import { crmProcedures } from './procedures/crm';
import { leadAutomationProcedures } from './procedures/leadAutomation';
import { outreachProcedures } from './procedures/outreach';
import { outreachMailboxProcedures } from './procedures/outreachMailboxes';
import { outreachSequenceProcedures } from './procedures/outreachSequences';
import { outreachSendingProcedures } from './procedures/outreachSending';
import { outreachResultProcedures } from './procedures/outreachResults';
import { outreachReplyProcedures } from './procedures/outreachReplies';
import { outreachEnrollmentProcedures } from './procedures/outreachEnrollments';
import { outreachSuppressionProcedures } from './procedures/outreachSuppressions';
import { newsletterProcedures } from './procedures/newsletter';
import { newsletterIssueProcedures } from './procedures/newsletterIssues';
import { invoicingProcedures } from './procedures/invoicing';
import { invoicesProcedures } from './procedures/invoices';
import { testingProcedures } from './procedures/testing';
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
     ...wikiProcedures,
     ...calendarProcedures,
     ...chatProcedures,
     ...crmProcedures,
     ...leadAutomationProcedures,
     ...outreachProcedures,
     ...outreachMailboxProcedures,
     ...outreachSequenceProcedures,
     ...outreachSendingProcedures,
     ...outreachResultProcedures,
     ...outreachReplyProcedures,
     ...outreachEnrollmentProcedures,
     ...outreachSuppressionProcedures,
     ...newsletterProcedures,
     ...newsletterIssueProcedures,
     ...invoicingProcedures,
     ...invoicesProcedures,
     ...testingProcedures,
};

/** Map of procedure name to procedure. */
export type ProcedureMap = typeof procedures;
/** Procedure name. */
export type ProcedureName = keyof ProcedureMap;
