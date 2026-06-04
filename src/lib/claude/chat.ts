import type Anthropic from "@anthropic-ai/sdk";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recordAuditLog } from "./audit-log";
import { buildSystemPrompt, type BuildSystemPromptInput } from "./system-prompt";
import { buildToolCatalog, getToolDefinitions } from "./tools";
import { executeToolUse } from "./tools/executor";
import { getToolPolicyForAudit } from "./tools/policy";
import { getServerToolUses, getToolUses, getWebSearchResults } from "./message-blocks";
import { persistUsage } from "./usage-metrics";
import { getProvider, resolveModel } from "./providers";
import type { ProviderAdapter, ProviderId } from "./providers";
import type { ChatEvent } from "./chat-events";

// =============================================================================
// Multi-turn chat loop per plan D3.
//
// One call to runChatLoop covers a single human turn — possibly producing
// many provider turns (assistant text + tool_use, server tool_result,
// assistant text + tool_use, ..., assistant end_turn). Events stream to the
// caller via emit(); persistence happens message-by-message so re-hydration
// from DB works even if the client disconnected mid-loop.
//
// Continue-after-disconnect: the loop runs to completion regardless of client
// state. The emit callback can no-op when the stream is closed; the work
// itself proceeds.
//
// Tools are bound to the workspace + active HubSpot portal via
// buildToolCatalog(ctx). claudeMessageId in ctx is updated each round to point
// at the assistant message row that emitted the tool_use blocks — used for
// audit_log.claude_message_id and workspaces.context_updated_by_message_id
// (update_client_context tool).
//
// The ProviderAdapter contract (plan D-PV1) keeps this loop provider-agnostic.
// AnthropicProvider applies cache markers + injects web_search internally;
// future providers translate at their own boundary.
// =============================================================================

// Safety net: an unbounded tool loop is a bug or a runaway model. 25 rounds
// is generous for legitimate audits + planning that still need to terminate.
const MAX_TOOL_ROUNDS = 25;

export type RunChatLoopInput = {
  workspaceId: string;
  hubspotConnectionId: string | null;
  userId: string;
  taskId: string;
  systemPromptInput: BuildSystemPromptInput;
  initialMessages: Anthropic.Messages.MessageParam[];
  // (provider, model) tuple resolved by the caller via resolveModel(). The
  // chat loop never reaches into the DB itself — the API route loads the
  // Initiative + Task and hands the pair in.
  provider: ProviderId;
  model: string;
  emit: (event: ChatEvent) => void;
};

export async function runChatLoop(input: RunChatLoopInput): Promise<void> {
  const { workspaceId, hubspotConnectionId, userId, taskId, systemPromptInput, emit } = input;
  const messages: Anthropic.Messages.MessageParam[] = [...input.initialMessages];

  const provider = getProvider(input.provider);
  const model = input.model;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    // Rebuild request inputs each round so updates to context (e.g.,
    // update_client_context tool firing in the same loop) reflect on the
    // next turn. Build is cheap; system blocks are referenced, not deep-copied.
    const systemBlocks = buildSystemPrompt(systemPromptInput);
    const tools = getToolDefinitions();

    let finalMessage: Anthropic.Messages.Message;
    try {
      const turn = provider.streamChatTurn({
        model,
        systemBlocks,
        tools,
        messages,
        // 16k is enough for tool_use blocks carrying ~100 records of CSV
        // import payload (each contact ~150-250 tokens of JSON × 100 = ~20k
        // worst case still risks stop=max_tokens, but covers the realistic
        // 50-100 row case where the dry-run preview also goes back in
        // tool_result). Sonnet 4.6 ceiling is 64k; cost is per output token
        // used, not per max, so raising the cap is free for normal turns.
        // Bumping to 16k after observing stop=max_tokens on a 100-contact
        // import attempt that truncated the bulk_upsert tool_use mid-write.
        maxTokens: 16384,
      });

      for await (const event of turn.events) {
        emit(event);
      }

      finalMessage = await turn.finalMessage();
    } catch (err) {
      emit({
        type: "error",
        code: "provider_stream_failed",
        message: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    const admin = createSupabaseAdminClient();

    // Persist assistant turn. Service role to bypass RLS — the chat loop is
    // a server-side actor, not the user. Members can read these rows.
    const { data: assistantRow, error: assistantErr } = await admin
      .from("messages")
      .insert({
        task_id: taskId,
        role: "assistant",
        content: finalMessage.content as never,
        synthetic: false,
      })
      .select("id")
      .single();

    if (assistantErr || !assistantRow) {
      emit({
        type: "error",
        code: "assistant_persist_failed",
        message: assistantErr?.message ?? "unknown",
      });
      return;
    }

    emit({
      type: "turn_persisted",
      messageId: assistantRow.id,
      role: "assistant",
      synthetic: false,
    });

    // Best-effort usage logging. Does not block the loop on failure.
    // Cost computation lives in pricing.ts (provider-agnostic lookup by
    // model name); self-hosted Ollama models resolve to zero there.
    await persistUsage({
      workspaceId,
      taskId,
      messageId: assistantRow.id,
      model,
      usage: finalMessage.usage,
      stopReason: finalMessage.stop_reason,
    });

    // Audit hosted server-tool calls (web_search). Anthropic ran them, but
    // we still want a row per call alongside our local tool audit log so
    // the operator dashboard sees the full picture in one place. No-op for
    // providers that don't emit server_tool_use blocks.
    await auditServerToolUses({
      finalMessage,
      ctx: { workspaceId, userId, claudeMessageId: assistantRow.id },
      emit,
    });

    // Append assistant turn to in-memory messages for the next iteration
    // (and so cache markers can find a penultimate message correctly).
    messages.push({ role: "assistant", content: finalMessage.content });

    if (finalMessage.stop_reason !== "tool_use") {
      emit({ type: "done", rounds: round + 1 });
      return;
    }

    // Tool use round: execute each tool_use block in parallel. ctx carries
    // the assistant message id (audit_log + update_client_context need it).
    const toolUseBlocks = getToolUses(finalMessage.content);

    const ctx = {
      workspaceId,
      hubspotConnectionId,
      userId,
      taskId,
      initiativeId: input.systemPromptInput.task.initiativeId,
      claudeMessageId: assistantRow.id,
    };
    const catalog = buildToolCatalog(ctx);

    const toolResults = await Promise.all(
      toolUseBlocks.map(async (block) => {
        const result = await executeToolUse({
          toolUse: { id: block.id, name: block.name, input: block.input },
          ctx,
          catalog,
        });
        emit({
          type: "tool_executed",
          tool_use_id: block.id,
          name: block.name,
          input: block.input,
          assistantMessageId: assistantRow.id,
          result: result.block.content,
          is_error: result.isError,
          durationMs: result.durationMs,
          toolPolicy: result.toolPolicy,
          pendingApproval: result.pendingApproval,
        });
        return result.block;
      }),
    );

    // Persist synthetic user message carrying the tool_result blocks. UI
    // renders this row as collapsed tool cards, not chat bubbles.
    const { data: syntheticRow, error: syntheticErr } = await admin
      .from("messages")
      .insert({
        task_id: taskId,
        role: "user",
        content: toolResults as never,
        synthetic: true,
      })
      .select("id")
      .single();

    if (syntheticErr || !syntheticRow) {
      emit({
        type: "error",
        code: "synthetic_persist_failed",
        message: syntheticErr?.message ?? "unknown",
      });
      return;
    }

    emit({
      type: "turn_persisted",
      messageId: syntheticRow.id,
      role: "user",
      synthetic: true,
    });

    // Feed tool_results back into the loop as the next user message. The
    // cast handles ToolResultBlock vs SDK type drift (our document-with-
    // file_id source is API-valid but not yet typed in the SDK).
    messages.push({
      role: "user",
      content: toolResults as unknown as Anthropic.Messages.ContentBlockParam[],
    });
  }

  emit({
    type: "error",
    code: "max_tool_rounds_exceeded",
    message: `Loop atingiu ${MAX_TOOL_ROUNDS} rodadas sem terminar. Encerrando para evitar runaway.`,
  });
}

// Intercepts hosted tool calls (web_search) in the assistant turn for audit
// log + UI parity with our local tools. Anthropic emits server_tool_use +
// web_search_tool_result blocks in finalMessage.content; we pair them by
// tool_use_id, persist to audit_log, and emit a synthetic tool_executed
// event so the chat UI renders the search alongside other tool cards.
//
// Non-Anthropic providers don't emit server_tool_use blocks, so this is a
// no-op for them — no provider gate needed.
async function auditServerToolUses(input: {
  finalMessage: Anthropic.Messages.Message;
  ctx: { workspaceId: string; userId: string; claudeMessageId: string };
  emit: (event: ChatEvent) => void;
}): Promise<void> {
  const { finalMessage, ctx, emit } = input;

  const serverUses = getServerToolUses(finalMessage.content);
  if (serverUses.length === 0) return;

  const searchResults = getWebSearchResults(finalMessage.content);

  for (const use of serverUses) {
    const resultBlock = searchResults.find((r) => r.tool_use_id === use.id);

    // result.content shape: array of WebSearchResultBlock on success, or a
    // single WebSearchToolResultError on failure (has error_code field).
    const rawResult = resultBlock?.content;
    const isError =
      rawResult !== undefined &&
      !Array.isArray(rawResult) &&
      typeof rawResult === "object" &&
      rawResult !== null &&
      "type" in rawResult &&
      (rawResult as { type?: unknown }).type === "web_search_tool_result_error";

    await recordAuditLog({
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      claudeMessageId: ctx.claudeMessageId,
      toolName: use.name,
      input: use.input,
      result: rawResult,
      isError,
      toolPolicy: getToolPolicyForAudit(use.name),
    });

    emit({
      type: "tool_executed",
      tool_use_id: use.id,
      name: use.name,
      input: use.input,
      assistantMessageId: ctx.claudeMessageId,
      result: rawResult,
      is_error: isError,
      durationMs: 0, // server-side; we don't have Anthropic's timing
      toolPolicy: getToolPolicyForAudit(use.name) ?? undefined,
    });
  }
}

export type { ProviderAdapter };
export type { ChatEvent };
export { resolveModel };
