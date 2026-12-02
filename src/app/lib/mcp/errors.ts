/**
 * Errors shared by the MCP tools and the data layer.
 *
 * @module lib/mcp/errors
 */

/**
 * Error whose message is safe to show to the client verbatim (Polish, no
 * internals). Any other error is reported as a generic internal error.
 */
export class McpToolError extends Error {
     /**
      * @param message - User-facing message
      */
     constructor(message: string) {
          super(message);
          this.name = 'McpToolError';
     }
}
