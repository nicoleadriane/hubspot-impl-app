import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ToolPolicyAuditSnapshot } from "./tools/policy";

// =============================================================================
// Centralised writer for audit_log rows. Mirrors persistUsage in
// usage-metrics.ts: keyword-args signature, silent on insert failure, single
// home for the schema mapping. Callers that need different result shapes
// (dry-run vs real execution, server-side web_search vs local tool) just
// pass whatever JSON-shaped value fits — the column is jsonb.
//
// Best-effort: a failed audit insert must not break the chat loop. Errors
// land in console; production should route them to an observability channel.
// =============================================================================

export async function recordAuditLog(input: {
  workspaceId: string;
  userId: string;
  // Null for events outside a chat turn (e.g. HubSpot OAuth reconnect).
  claudeMessageId: string | null;
  toolName: string;
  input: unknown;
  result: unknown;
  isError: boolean;
  durationMs?: number;
  toolPolicy?: ToolPolicyAuditSnapshot | null;
}): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("audit_log").insert({
    workspace_id: input.workspaceId,
    user_id: input.userId,
    tool_name: input.toolName,
    input: input.input as never,
    result: attachToolPolicy(input.result, input.toolPolicy) as never,
    is_error: input.isError,
    duration_ms: input.durationMs,
    claude_message_id: input.claudeMessageId,
  });
  if (error) {
    console.error("[audit_log] insert failed:", error.message);
  }
}

function attachToolPolicy(
  result: unknown,
  toolPolicy: ToolPolicyAuditSnapshot | null | undefined,
): unknown {
  if (!toolPolicy) return result;
  return {
    payload: result,
    tool_policy: toolPolicy,
  };
}
