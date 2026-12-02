/**
 * MCP over stateless Streamable HTTP with JSON responses: a small JSON-RPC 2.0
 * dispatcher for `initialize`, `ping`, `tools/list` and `tools/call`.
 * Framework-free so it can be tested without Next.js.
 *
 * @module lib/mcp/protocol
 */

import type { McpContext, ToolDef } from './tool';

/** Protocol revisions this server speaks, newest first. */
export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;

/** JSON-RPC error codes used by the server. */
export const RPC_ERRORS = {
     parseError: -32700,
     invalidRequest: -32600,
     methodNotFound: -32601,
     invalidParams: -32602,
     internalError: -32603,
} as const;

/** Static description of the server. */
export interface McpServerDef {
     info: { name: string; title?: string; version: string };
     instructions: string;
     tools: ToolDef[];
}

/** JSON-RPC response object. */
export type RpcResponse =
     | { jsonrpc: '2.0'; id: string | number | null; result: unknown }
     | { jsonrpc: '2.0'; id: string | number | null; error: { code: number; message: string } };

/** HTTP-level outcome: status code and JSON body (null means empty 202). */
export interface HttpOutcome {
     status: number;
     body: RpcResponse | RpcResponse[] | null;
}

/** Shape of an incoming JSON-RPC message after basic checks. */
interface RpcMessage {
     jsonrpc: '2.0';
     id?: string | number | null;
     method?: string;
     params?: unknown;
}

/**
 * Builds a JSON-RPC error response.
 *
 * @param id - Request id (null when unknown)
 * @param code - Error code
 * @param message - Error message
 * @returns Response object
 */
export function rpcError(id: string | number | null, code: number, message: string): RpcResponse {
     return { jsonrpc: '2.0', id, error: { code, message } };
}

/**
 * Picks the protocol version for `initialize`: the client's when supported,
 * otherwise the newest one this server speaks.
 *
 * @param requested - Version sent by the client
 * @returns Negotiated version
 */
export function negotiateVersion(requested: unknown): string {
     return typeof requested === 'string' && (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested) ? requested : SUPPORTED_PROTOCOL_VERSIONS[0];
}

/**
 * Whether a message carries a request id (notifications and responses do not need an answer).
 *
 * @param msg - Message
 * @returns True for requests
 */
function isRequest(msg: RpcMessage): boolean {
     return typeof msg.method === 'string' && msg.id !== undefined && msg.id !== null;
}

/**
 * Handles one JSON-RPC message.
 *
 * @param raw - Untrusted message
 * @param server - Server definition
 * @param ctx - Request context for tool calls
 * @returns Response, or null for notifications and client responses
 */
async function handleMessage(raw: unknown, server: McpServerDef, ctx: McpContext): Promise<RpcResponse | null> {
     if (!raw || typeof raw !== 'object' || Array.isArray(raw) || (raw as RpcMessage).jsonrpc !== '2.0') {
          return rpcError(null, RPC_ERRORS.invalidRequest, 'Invalid Request');
     }
     const msg = raw as RpcMessage;
     if (typeof msg.method !== 'string') return null; // a response from the client
     if (!isRequest(msg)) return null; // notification, e.g. notifications/initialized
     const id = msg.id as string | number;
     const params = (msg.params && typeof msg.params === 'object' ? msg.params : {}) as Record<string, unknown>;

     switch (msg.method) {
          case 'initialize':
               return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                         protocolVersion: negotiateVersion(params.protocolVersion),
                         capabilities: { tools: { listChanged: false } },
                         serverInfo: server.info,
                         instructions: server.instructions,
                    },
               };
          case 'ping':
               return { jsonrpc: '2.0', id, result: {} };
          case 'tools/list':
               return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                         tools: server.tools.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })),
                    },
               };
          case 'tools/call': {
               const tool = server.tools.find((t) => t.name === params.name);
               if (typeof params.name !== 'string' || !tool) return rpcError(id, RPC_ERRORS.invalidParams, `Unknown tool: ${String(params.name)}`);
               try {
                    return { jsonrpc: '2.0', id, result: await tool.execute(params.arguments ?? {}, ctx) };
               } catch (err) {
                    console.error('[mcp] tools/call crashed', { requestId: ctx.requestId, err });
                    return rpcError(id, RPC_ERRORS.internalError, 'Internal error');
               }
          }
          default:
               return rpcError(id, RPC_ERRORS.methodNotFound, `Method not found: ${msg.method}`);
     }
}

/**
 * Handles the parsed body of a POST to the MCP endpoint (a message or a batch).
 *
 * @param body - Parsed JSON body
 * @param server - Server definition
 * @param ctx - Request context
 * @returns HTTP status and body; 202 with no body when nothing needs an answer
 */
export async function handleMcpBody(body: unknown, server: McpServerDef, ctx: McpContext): Promise<HttpOutcome> {
     if (Array.isArray(body)) {
          if (body.length === 0) return { status: 400, body: rpcError(null, RPC_ERRORS.invalidRequest, 'Empty batch') };
          const responses: RpcResponse[] = [];
          for (const item of body) {
               const res = await handleMessage(item, server, ctx);
               if (res) responses.push(res);
          }
          return responses.length ? { status: 200, body: responses } : { status: 202, body: null };
     }
     const res = await handleMessage(body, server, ctx);
     return res ? { status: 200, body: res } : { status: 202, body: null };
}
