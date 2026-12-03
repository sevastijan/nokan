/**
 * Audit trail of MCP tool calls (`mcp_audit_log`).
 *
 * @module lib/mcp/audit
 */

import type { Db } from '@/server/db/client';
import type { Prisma } from '@/generated/prisma/client';
import type { AuditEntry } from './tool';

/** Credential-looking fragments scrubbed from free-text messages. */
const MESSAGE_SECRETS: Array<[RegExp, string]> = [
     [/(\w+:\/\/)[^\s/@:]+:[^\s/@]+@/g, '$1***@'],
     [/\b(Bearer|Basic)\s+[^\s,;]+/gi, '$1 ***'],
     [/\b(nmcp_[a-z]+|nkn_[a-z]+|xox[abprs]|sk_(?:live|test))_?[-\w]+/gi, '***'],
     [/([\w-]*(?:token|password|passwd|pwd|secret|api[_-]?key)[\w-]*)(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi, '$1$2***'],
];

/**
 * Masks credentials in a free-text message.
 *
 * @param message - Raw message
 * @returns Redacted message
 */
export function redactMessage(message: string): string {
     let out = message;
     for (const [pattern, replacement] of MESSAGE_SECRETS) out = out.replace(pattern, replacement);
     return out;
}

/**
 * Builds an audit writer for one request. The writer never throws: a failed
 * audit write must not turn an executed action into a reported error.
 *
 * @param db - Prisma client
 * @param who - User and client of the request
 * @returns Audit writer
 */
export function createAuditWriter(db: Db, who: { userId: string; email: string; clientId: string; requestId: string }) {
     return async (entry: AuditEntry): Promise<void> => {
          try {
               await db.mcp_audit_log.create({
                    data: {
                         user_id: who.userId,
                         user_email: who.email,
                         client_id: who.clientId,
                         tool: entry.tool,
                         args: (entry.args ?? {}) as Prisma.InputJsonValue,
                         outcome: entry.outcome,
                         message: entry.message === undefined ? null : redactMessage(entry.message),
                    },
               });
          } catch (err) {
               console.error('[mcp] audit write failed', { tool: entry.tool, requestId: who.requestId, err });
          }
     };
}
