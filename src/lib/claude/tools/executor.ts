import type Anthropic from "@anthropic-ai/sdk";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { attemptWriteTool } from "../write-approval-gate";
import type { Tool, ToolContext, ToolResult, ToolResultBlock, ToolResultContent } from "./types";
import { MAX_TOOL_RESULT_BYTES, WRITE_TOOL_NAMES } from "./types";

// =============================================================================
// Tool executor.
//
// Read path: runs tool.execute, applies size cap, audits to `audit_log`,
// returns a tool_result block ready for the next user-message of the
// chat loop.
//
// Write path: delegates to `attemptWriteTool` in `write-approval-gate.ts`.
// The gate owns the entire safety story (dry-run forcing, canonical hash,
// pending_write_approvals handshake, rate limiting, audit_log rows). The
// executor only adapts the gate's mode-tagged result back into the
// tool_result block shape the chat loop expects.
// =============================================================================

export type ExecuteToolUseInput = {
  toolUse: { id: string; name: string; input: unknown };
  ctx: ToolContext;
  catalog: Tool[];
};

export type ExecutedToolResult = {
  block: Anthropic.Messages.ToolResultBlockParam;
  durationMs: number;
  isError: boolean;
  // Populated when this execution was a dry-run that created (or refreshed)
  // a pending_write_approvals row. The chat loop forwards this to the SSE
  // client so the UI can render the [Aprovar]/[Rejeitar] card immediately
  // (without waiting for the next router.refresh).
  pendingApproval?: { expiresAt: string };
};

export async function executeToolUse(input: ExecuteToolUseInput): Promise<ExecutedToolResult> {
  const { toolUse, ctx, catalog } = input;
  const tool = catalog.find((t) => t.definition.name === toolUse.name);

  const startedAt = Date.now();

  if (!tool) {
    const content = `Tool "${toolUse.name}" não existe no catálogo. Tools disponíveis: ${catalog.map((t) => t.definition.name).join(", ")}.`;
    await persistAudit({
      ctx,
      toolName: toolUse.name,
      input: toolUse.input,
      result: { content },
      isError: true,
      durationMs: Date.now() - startedAt,
    });
    return {
      block: { type: "tool_result", tool_use_id: toolUse.id, content, is_error: true },
      durationMs: Date.now() - startedAt,
      isError: true,
    };
  }

  if (WRITE_TOOL_NAMES.has(toolUse.name)) {
    return adaptGateResult(toolUse.id, await attemptWriteTool({ tool, toolUse, ctx }));
  }

  // -------- Read tool path --------
  let result: ToolResult;
  try {
    result = await tool.execute(toolUse.input, ctx);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    result = { isError: true, content: `Erro inesperado na execução do tool: ${msg}` };
  }

  const durationMs = Date.now() - startedAt;
  const capped = applySizeCap(result);

  await persistAudit({
    ctx,
    toolName: toolUse.name,
    input: toolUse.input,
    result: { content: capped.content },
    isError: capped.isError,
    durationMs,
  });

  return {
    block: {
      type: "tool_result",
      tool_use_id: toolUse.id,
      // ToolResultContent (our typed union) matches the API shape including
      // document-with-file_id, which the SDK types do not yet expose. Cast
      // at this boundary; runtime payload is correct.
      content: capped.content as Anthropic.Messages.ToolResultBlockParam["content"],
      is_error: capped.isError,
    },
    durationMs,
    isError: capped.isError,
  };
}

// Converts the gate's mode-tagged AttemptResult into the chat-loop's
// tool_result block shape. dry_run is NOT an error (it produced a preview
// for the user); blocked IS an error (the loop must surface the reason to
// Claude so it can re-prompt or back off).
function adaptGateResult(
  toolUseId: string,
  attempt: Awaited<ReturnType<typeof attemptWriteTool>>,
): ExecutedToolResult {
  switch (attempt.mode) {
    case "dry_run": {
      const capped = applySizeCap({ isError: false, content: attempt.preview });
      return {
        block: {
          type: "tool_result",
          tool_use_id: toolUseId,
          content: capped.content as Anthropic.Messages.ToolResultBlockParam["content"],
          is_error: false,
        },
        durationMs: attempt.durationMs,
        isError: false,
        pendingApproval: { expiresAt: attempt.expiresAt },
      };
    }
    case "executed": {
      const capped = applySizeCap({ isError: false, content: attempt.result });
      return {
        block: {
          type: "tool_result",
          tool_use_id: toolUseId,
          content: capped.content as Anthropic.Messages.ToolResultBlockParam["content"],
          is_error: false,
        },
        durationMs: attempt.durationMs,
        isError: false,
      };
    }
    case "blocked": {
      return {
        block: {
          type: "tool_result",
          tool_use_id: toolUseId,
          content: attempt.message,
          is_error: true,
        },
        durationMs: attempt.durationMs,
        isError: true,
      };
    }
  }
}

// Caps text content at MAX_TOOL_RESULT_BYTES. Document blocks pass through
// (they're file_id references). For block arrays, we truncate individual
// text blocks proportionally, marking each truncation site.
function applySizeCap(result: ToolResult): {
  content: ToolResultContent;
  isError: boolean;
} {
  if (typeof result.content === "string") {
    const bytes = Buffer.byteLength(result.content, "utf-8");
    if (bytes <= MAX_TOOL_RESULT_BYTES) {
      return { content: result.content, isError: result.isError };
    }
    const truncated = truncateUtf8(result.content, MAX_TOOL_RESULT_BYTES);
    return {
      content: `${truncated}\n\n[truncated: resposta original tinha ${bytes} bytes, limite é ${MAX_TOOL_RESULT_BYTES}.]`,
      isError: result.isError,
    };
  }

  // Block array. Cap is applied per text block; document blocks pass through.
  let usedBytes = 0;
  const out: ToolResultBlock[] = [];
  for (const block of result.content) {
    if (block.type !== "text") {
      out.push(block);
      continue;
    }
    const bytes = Buffer.byteLength(block.text, "utf-8");
    const remaining = MAX_TOOL_RESULT_BYTES - usedBytes;
    if (remaining <= 0) {
      out.push({ type: "text", text: "[truncated: limite total atingido.]" });
      break;
    }
    if (bytes <= remaining) {
      out.push(block);
      usedBytes += bytes;
    } else {
      out.push({
        type: "text",
        text: `${truncateUtf8(block.text, remaining)}\n\n[truncated.]`,
      });
      usedBytes = MAX_TOOL_RESULT_BYTES;
    }
  }
  return { content: out, isError: result.isError };
}

function truncateUtf8(input: string, maxBytes: number): string {
  // Naive byte-aware truncation. Cuts at maxBytes characters first, then
  // shrinks one char at a time if a multibyte char straddles the boundary.
  let out = input.slice(0, maxBytes);
  while (Buffer.byteLength(out, "utf-8") > maxBytes && out.length > 0) {
    out = out.slice(0, -1);
  }
  return out;
}

async function persistAudit(params: {
  ctx: ToolContext;
  toolName: string;
  input: unknown;
  result: unknown;
  isError: boolean;
  durationMs: number;
}): Promise<void> {
  const admin = createSupabaseAdminClient();
  // Best-effort: a failed audit insert must not break the chat loop. Log and
  // continue. Production would surface this to an observability channel.
  const { error } = await admin.from("audit_log").insert({
    workspace_id: params.ctx.workspaceId,
    user_id: params.ctx.userId,
    tool_name: params.toolName,
    input: params.input as never,
    result: params.result as never,
    is_error: params.isError,
    duration_ms: params.durationMs,
    claude_message_id: params.ctx.claudeMessageId,
  });
  if (error) {
    console.error("[audit_log] insert failed:", error.message);
  }
}
