/**
 * `defineTool` — the single way Nokan MCP tools are declared. It adds the
 * cross-cutting rules: argument validation, annotations from `kind`, audit of
 * data-changing calls and failures, and safe error results.
 *
 * @module lib/mcp/tool
 */

import { McpToolError } from './errors';
import { ArgumentsError, parseArgs, toJsonSchema, type Infer, type JsonSchema, type Shape } from './schema';
import type { NokanRepository } from './repository';
import type { SlackNotificationPayload } from '@/app/types/slackTypes';

export { McpToolError };

/** Outcome stored in the audit log. */
export type AuditOutcome = 'ok' | 'error';

/** One audit entry. */
export interface AuditEntry {
     tool: string;
     args: unknown;
     outcome: AuditOutcome;
     message?: string;
}

/** Per-request context handed to every tool. */
export interface McpContext {
     user: { id: string; email: string; name: string | null };
     /** OAuth client the request came from. */
     clientId: string;
     requestId: string;
     /** Data access scoped to the user's boards. */
     repo: NokanRepository;
     /** Writes an audit entry; must never throw. */
     audit: (entry: AuditEntry) => Promise<void>;
     /** Announces a task change on the board's Slack channel; must never throw. */
     notify: (payload: SlackNotificationPayload) => Promise<void>;
}

/** MCP tool result (`CallToolResult`). */
export interface CallToolResult {
     content: Array<{ type: 'text'; text: string }>;
     structuredContent?: Record<string, unknown>;
     isError?: boolean;
}

/** What a tool's `run` returns: short text for the model plus optional data. */
export interface ToolResult {
     text: string;
     /** Must be an object (it becomes `structuredContent`); wrap lists, e.g. `{ items }`. */
     data?: Record<string, unknown>;
}

/** read: no side effects; write: changes data, audited. */
export type ToolKind = 'read' | 'write';

/** Tool declaration accepted by `defineTool`. */
export interface ToolSpec<S extends Shape> {
     /** snake_case name, unique across the server */
     name: string;
     /** Short human title */
     title: string;
     /** What it does and when to use it (for the model) */
     description: string;
     kind: ToolKind;
     /** Argument shape */
     input: S;
     /**
      * Performs the action. Throw McpToolError for messages meant for the user.
      *
      * @param args - Validated arguments
      * @param ctx - Request context
      */
     run: (args: Infer<S>, ctx: McpContext) => Promise<ToolResult>;
}

/** A registered tool. */
export interface ToolDef {
     name: string;
     title: string;
     description: string;
     kind: ToolKind;
     inputSchema: JsonSchema;
     annotations: { title: string; readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
     /**
      * Validates the arguments, runs the tool and returns the MCP result.
      *
      * @param rawArgs - Untrusted arguments from `tools/call`
      * @param ctx - Request context
      */
     execute: (rawArgs: unknown, ctx: McpContext) => Promise<CallToolResult>;
}

/** Keys never stored in the audit log. */
const SENSITIVE_KEY = /token|password|secret/i;
/** Longest string kept in audited values. */
const MAX_STRING = 500;

/**
 * Copy of arguments safe for the audit log: sensitive keys removed, long strings truncated.
 *
 * @param value - Raw value
 * @returns Redacted JSON-compatible copy
 */
export function redactArgs(value: unknown): unknown {
     if (typeof value === 'string') return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
     if (Array.isArray(value)) return value.map(redactArgs);
     if (value && typeof value === 'object') {
          const out: Record<string, unknown> = {};
          for (const [key, v] of Object.entries(value)) {
               if (SENSITIVE_KEY.test(key) || v === undefined) continue;
               out[key] = redactArgs(v);
          }
          return out;
     }
     return value;
}

/**
 * Converts a ToolResult into an MCP result.
 *
 * @param result - Tool result
 * @returns CallToolResult
 */
function toCallResult(result: ToolResult): CallToolResult {
     const out: CallToolResult = { content: [{ type: 'text', text: result.text }] };
     if (result.data) out.structuredContent = result.data;
     return out;
}

/**
 * MCP error result.
 *
 * @param text - Message for the client
 * @returns CallToolResult with isError
 */
function errorResult(text: string): CallToolResult {
     return { content: [{ type: 'text', text }], isError: true };
}

/**
 * Declares an MCP tool.
 *
 * @param spec - Tool declaration
 * @returns ToolDef ready to be registered
 * @example
 * defineTool({ name: 'whoami', title: 'Kim jestem', description: '...', kind: 'read', input: {}, run: async (_a, ctx) => ({ text: ctx.user.email }) })
 */
export function defineTool<S extends Shape>(spec: ToolSpec<S>): ToolDef {
     const { name, title, description, kind, input, run } = spec;

     async function execute(rawArgs: unknown, ctx: McpContext): Promise<CallToolResult> {
          try {
               const args = parseArgs(input, rawArgs);
               const result = await run(args, ctx);
               if (kind === 'write') await ctx.audit({ tool: name, args: redactArgs(args), outcome: 'ok', message: result.text.slice(0, MAX_STRING) });
               return toCallResult(result);
          } catch (err) {
               const known = err instanceof McpToolError || err instanceof ArgumentsError;
               if (!known) console.error(`[mcp] tool ${name} failed`, { requestId: ctx.requestId, err });
               const message = err instanceof Error ? err.message : String(err);
               await ctx.audit({ tool: name, args: redactArgs(rawArgs ?? {}), outcome: 'error', message: message.slice(0, MAX_STRING) });
               return errorResult(known ? message : `Nie udało się wykonać operacji (błąd wewnętrzny, requestId: ${ctx.requestId}).`);
          }
     }

     return {
          name,
          title,
          description,
          kind,
          inputSchema: toJsonSchema(input),
          annotations: { title, readOnlyHint: kind === 'read', destructiveHint: false, idempotentHint: kind === 'read', openWorldHint: false },
          execute,
     };
}
