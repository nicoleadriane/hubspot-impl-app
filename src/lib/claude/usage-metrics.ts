import type Anthropic from "@anthropic-ai/sdk";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { computeCostMicroUsd } from "./pricing";

// =============================================================================
// Persists one row of token/cache usage to claude_usage_metrics per plan D7h.
//
// Called by the chat loop after each `message_stop` event from Anthropic.
// Best-effort: failure to log usage does not break the chat loop. Insert
// errors are surfaced via console for now; production should route to an
// observability channel.
//
// When 1-hour caching ships (post-MVP), the SDK's `Usage` object exposes
// `cache_creation` with `ephemeral_5m_input_tokens` and
// `ephemeral_1h_input_tokens` breakdowns — add columns and capture then.
// =============================================================================

export async function persistUsage(input: {
  workspaceId: string;
  taskId: string;
  messageId: string;
  model: string;
  usage: Anthropic.Messages.Usage;
  stopReason: string | null;
}): Promise<void> {
  const tokens = {
    input_tokens: input.usage.input_tokens ?? 0,
    output_tokens: input.usage.output_tokens ?? 0,
    cache_creation_input_tokens: input.usage.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: input.usage.cache_read_input_tokens ?? 0,
  };
  const costMicroUsd = computeCostMicroUsd(input.model, tokens);

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("claude_usage_metrics").insert({
    workspace_id: input.workspaceId,
    task_id: input.taskId,
    message_id: input.messageId,
    model: input.model,
    ...tokens,
    cost_micro_usd: costMicroUsd,
    stop_reason: input.stopReason,
  });
  if (error) {
    console.error("[claude_usage_metrics] insert failed:", error.message);
  }
}
