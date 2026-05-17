import type Anthropic from "@anthropic-ai/sdk";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { anthropic, ANTHROPIC_BETAS, DEFAULT_MODEL } from "./client";
import {
  applyMessageHistoryCacheMarker,
  applySystemPromptCacheMarkers,
  applyToolsCacheMarker,
} from "./cache-control";
import { buildSystemPrompt, type BuildSystemPromptInput } from "./system-prompt";
import { buildToolCatalog, getToolDefinitions } from "./tools";
import { executeToolUse } from "./tools/executor";
import { persistUsage } from "./usage-metrics";

// =============================================================================
// Multi-turn chat loop per plan D3.
//
// One call to runChatLoop covers a single human turn — possibly producing
// many Anthropic turns (assistant text + tool_use, server tool_result,
// assistant text + tool_use, ..., assistant end_turn). Events stream to the
// caller via emit(); persistence happens message-by-message so re-hydration
// from DB works even if the client disconnected mid-loop.
//
// Continue-after-disconnect: the loop runs to completion regardless of client
// state. The emit callback can no-op when the stream is closed; the work
// itself proceeds.
//
// Tools are bound to the workspace via buildToolCatalog(ctx). claudeMessageId
// in ctx is updated each round to point at the assistant message row that
// emitted the tool_use blocks — used for audit_log.claude_message_id and
// workspaces.context_updated_by_message_id (update_client_context tool).
// =============================================================================

// Safety net: an unbounded tool loop is a bug or a runaway model. 25 rounds
// is generous for legitimate audits + planning that still need to terminate.
const MAX_TOOL_ROUNDS = 25;

export type ChatEvent =
  | Anthropic.Messages.RawMessageStreamEvent // pass-through SDK events
  | {
      type: "tool_executed";
      tool_use_id: string;
      name: string;
      input: unknown;
      result: unknown;
      is_error: boolean;
      durationMs: number;
      // Set when this execution was a forced dry-run that left a
      // pending_write_approvals row. UI uses it to render the
      // [Aprovar]/[Rejeitar] card immediately.
      pendingApproval?: { expiresAt: string };
    }
  | { type: "turn_persisted"; messageId: string; role: "user" | "assistant"; synthetic: boolean }
  | { type: "error"; code: string; message: string }
  | { type: "done"; rounds: number };

export type RunChatLoopInput = {
  workspaceId: string;
  userId: string;
  taskId: string;
  systemPromptInput: BuildSystemPromptInput;
  initialMessages: Anthropic.Messages.MessageParam[];
  emit: (event: ChatEvent) => void;
};

export async function runChatLoop(input: RunChatLoopInput): Promise<void> {
  const { workspaceId, userId, taskId, systemPromptInput, emit } = input;
  const messages: Anthropic.Messages.MessageParam[] = [...input.initialMessages];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    // Rebuild request inputs each round so updates to context (e.g.,
    // update_client_context tool firing in the same loop) reflect on the
    // next turn. Rebuild is cheap; system blocks are referenced, not deep-copied.
    const systemBlocks = applySystemPromptCacheMarkers(buildSystemPrompt(systemPromptInput));
    const tools = applyToolsCacheMarker(getToolDefinitions());
    const cachedMessages = applyMessageHistoryCacheMarker(messages);

    let finalMessage: Anthropic.Messages.Message;
    try {
      const stream = anthropic.messages.stream(
        {
          model: DEFAULT_MODEL,
          max_tokens: 4096,
          system: systemBlocks,
          tools,
          messages: cachedMessages,
        },
        { headers: { "anthropic-beta": ANTHROPIC_BETAS.join(",") } },
      );

      for await (const event of stream) {
        emit(event);
      }

      finalMessage = await stream.finalMessage();
    } catch (err) {
      emit({
        type: "error",
        code: "anthropic_stream_failed",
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
    await persistUsage({
      workspaceId,
      taskId,
      messageId: assistantRow.id,
      model: DEFAULT_MODEL,
      usage: finalMessage.usage,
      stopReason: finalMessage.stop_reason,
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
    const toolUseBlocks = finalMessage.content.filter(
      (b): b is Anthropic.Messages.ToolUseBlock => b.type === "tool_use",
    );

    const ctx = { workspaceId, userId, claudeMessageId: assistantRow.id };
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
          result: result.block.content,
          is_error: result.isError,
          durationMs: result.durationMs,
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
