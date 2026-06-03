import type Anthropic from "@anthropic-ai/sdk";

// =============================================================================
// Tool contract per plan D4a/D4e.
//
// Each tool lives in its own file and exports two things: `definition` (the
// JSON Schema sent to Claude) and `execute` (the server-side implementation).
// buildToolCatalog (index.ts) wires the catalog together with a ToolContext
// closure so workspaceId, userId, and the triggering claudeMessageId stay
// invisible to Claude.
//
// Tools are read-only in PR 3; write tools (create_/update_/bulk_upsert_) and
// their dry-run handshake land in PR 7.
// =============================================================================

// Closed over at catalog-build time. Tools never receive raw tokens, paths,
// or hub_id — only these scoped identifiers, which they pass into hubspotFetch
// or the workspace-files module by reference.
export type ToolContext = {
  workspaceId: string;
  hubspotConnectionId: string | null;
  userId: string;
  taskId: string;
  initiativeId: string;
  // The assistant message row that contained the tool_use block triggering
  // this execution. Used for audit_log.claude_message_id and (for the
  // update_client_context tool) workspaces.context_updated_by_message_id.
  claudeMessageId: string;
};

// Block types accepted in tool_result content. We declare these explicitly
// rather than reusing Anthropic.Messages.ToolResultBlockParam["content"]
// because the SDK's union (a) is optional/undefined-prone in current type
// definitions, and (b) does not yet expose the document-with-file_id source
// shape used by the Anthropic Files API beta. The API accepts it server-side
// — we cast at the boundary when assembling the request.
export type ToolResultBlock =
  | { type: "text"; text: string }
  | { type: "document"; source: { type: "file"; file_id: string } };

// Tool returns either a string (most cases) or an array of typed blocks
// (PDF reads return [text, document]).
export type ToolResultContent = string | ToolResultBlock[];

export type ToolResult =
  | { isError: false; content: ToolResultContent }
  | { isError: true; content: string };

export type Tool = {
  definition: Anthropic.Messages.Tool;
  execute: (input: unknown, ctx: ToolContext) => Promise<ToolResult>;
};

// Tools that need write-side machinery declare themselves here. The executor
// uses this set in PR 7 to force dry_run on the first attempt and route
// through pending_write_approvals. Read tools pass straight through.
export const WRITE_TOOL_NAMES = new Set<string>([
  "update_client_context",
  "create_hubspot_object",
  "update_hubspot_object",
  "bulk_upsert_hubspot_objects",
  "create_hubspot_property",
  "bulk_create_hubspot_properties",
]);

export const HUBSPOT_TOOL_NAMES = new Set<string>([
  "search_hubspot_objects",
  "get_hubspot_object",
  "list_hubspot_properties",
  "list_hubspot_owners",
  "search_hubspot_lists",
  "get_hubspot_list",
  "list_hubspot_workflows",
  "get_hubspot_workflow",
  "create_hubspot_object",
  "update_hubspot_object",
  "bulk_upsert_hubspot_objects",
  "create_hubspot_property",
  "bulk_create_hubspot_properties",
]);

export const HUBSPOT_WRITE_TOOL_NAMES = new Set<string>([
  "create_hubspot_object",
  "update_hubspot_object",
  "bulk_upsert_hubspot_objects",
  "create_hubspot_property",
  "bulk_create_hubspot_properties",
]);

// Hard cap on tool_result text size, per plan D4d. Anything larger gets
// truncated by the executor with a marker. Document/image blocks pass
// through (they're references, not content).
export const MAX_TOOL_RESULT_BYTES = 100 * 1024;
