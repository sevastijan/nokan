import { boardProcedures } from './procedures/boards';
import { columnProcedures, taskProcedures } from './procedures/tasks';

/**
 * Every procedure the browser can call, by name. Names match the RTK Query
 * endpoints they serve.
 */
export const procedures = {
     ...boardProcedures,
     ...columnProcedures,
     ...taskProcedures,
};

/** Map of procedure name to procedure. */
export type ProcedureMap = typeof procedures;
/** Procedure name. */
export type ProcedureName = keyof ProcedureMap;
