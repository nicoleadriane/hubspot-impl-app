import type Anthropic from "@anthropic-ai/sdk";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Tool, ToolContext, ToolResult, ToolResultBlock, ToolResultContent } from "./types";
import { MAX_TOOL_RESULT_BYTES, WRITE_TOOL_NAMES } from "./types";
import { hashToolInput } from "./hash";
import { checkAndIncrementWriteRate } from "./rate-limit";

// =============================================================================
// Tool executor.
//
// Read path (PR 3): runs tool.execute, applies size cap, audits, returns
// tool_result.
//
// Write path (PR 7): server-forced dry-run on the first attempt, then a
// canonical hash handshake via pending_write_approvals. The flow:
//   1. Claude emits tool_use for a write tool (dry_run undefined/true).
//   2. Executor forces dry_run=true (defense in depth — overrides any
//      `dry_run: false` Claude might try to set on first attempt).
//   3. Tool returns preview text. Executor inserts a pending_write_approvals
//      row keyed by hash of canonical input (excluding dry_run).
//   4. User approves via natural-language message. Claude reemits tool_use
//      with dry_run=false.
//   5. Executor recomputes the hash, finds the non-expired approval row,
//      runs rate-limit + real execution, deletes the approval row.
//
// Rate-limit is applied only on real executions (dry_run=false), not on
// previews. Bulk tools count records as writes; others count as 1.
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

  const isWrite = WRITE_TOOL_NAMES.has(toolUse.name);
  const requestedRealExecution =
    isWrite &&
    typeof toolUse.input === "object" &&
    toolUse.input !== null &&
    (toolUse.input as { dry_run?: unknown }).dry_run === false;

  // -------- Write tool path --------
  if (isWrite) {
    if (!requestedRealExecution) {
      return await runWriteDryRun({ toolUse, ctx, tool, startedAt });
    }
    return await runWriteReal({ toolUse, ctx, tool, startedAt });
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

// -- Write tool path helpers -------------------------------------------------

type WriteRunInput = {
  toolUse: ExecuteToolUseInput["toolUse"];
  ctx: ToolContext;
  tool: Tool;
  startedAt: number;
};

const APPROVAL_TTL_MS = 10 * 60_000;

async function runWriteDryRun({ toolUse, ctx, tool, startedAt }: WriteRunInput): Promise<ExecutedToolResult> {
  // Force dry_run=true regardless of what Claude passed. Defense in depth
  // against prompt injection trying to skip the preview step.
  const forcedInput =
    typeof toolUse.input === "object" && toolUse.input !== null
      ? { ...(toolUse.input as Record<string, unknown>), dry_run: true }
      : { dry_run: true };

  let result: ToolResult;
  try {
    result = await tool.execute(forcedInput, ctx);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    result = { isError: true, content: `Erro inesperado na execução do tool: ${msg}` };
  }

  const durationMs = Date.now() - startedAt;
  const capped = applySizeCap(result);

  let pendingApproval: { expiresAt: string } | undefined;

  if (!capped.isError) {
    // Persist the handshake row keyed by canonical input hash (dry_run
    // excluded). The user's approval will reemit with dry_run=false and
    // the hash will still match.
    const inputHash = hashToolInput(toolUse.input);
    const expiresAt = new Date(Date.now() + APPROVAL_TTL_MS).toISOString();
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("pending_write_approvals").insert({
      workspace_id: ctx.workspaceId,
      claude_message_id: ctx.claudeMessageId,
      tool_name: toolUse.name,
      input_hash: inputHash,
      expires_at: expiresAt,
    });
    if (error) {
      console.error("[pending_write_approvals] insert failed:", error.message);
    } else {
      pendingApproval = { expiresAt };
    }
  }

  await persistAudit({
    ctx,
    toolName: toolUse.name,
    input: toolUse.input,
    result: { content: capped.content, dry_run: true },
    isError: capped.isError,
    durationMs,
  });

  return {
    block: {
      type: "tool_result",
      tool_use_id: toolUse.id,
      content: capped.content as Anthropic.Messages.ToolResultBlockParam["content"],
      is_error: capped.isError,
    },
    durationMs,
    isError: capped.isError,
    pendingApproval,
  };
}

async function runWriteReal({ toolUse, ctx, tool, startedAt }: WriteRunInput): Promise<ExecutedToolResult> {
  const inputHash = hashToolInput(toolUse.input);
  const admin = createSupabaseAdminClient();

  const { data: approval } = await admin
    .from("pending_write_approvals")
    .select("id, expires_at")
    .eq("workspace_id", ctx.workspaceId)
    .eq("tool_name", toolUse.name)
    .eq("input_hash", inputHash)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (!approval) {
    const content =
      "Pré-visualização expirou ou não foi encontrada para este input. Refaça o dry-run primeiro (chame o tool sem dry_run ou com dry_run: true) para gerar uma nova pré-visualização e aguardar nova aprovação.";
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

  // Rate limit BEFORE running the real call. Counts bulk records as N writes.
  const writeCount = countWrites(toolUse);
  const rate = await checkAndIncrementWriteRate({
    workspaceId: ctx.workspaceId,
    writeCount,
  });
  if (!rate.ok) {
    await persistAudit({
      ctx,
      toolName: toolUse.name,
      input: toolUse.input,
      result: { content: rate.reason },
      isError: true,
      durationMs: Date.now() - startedAt,
    });
    return {
      block: { type: "tool_result", tool_use_id: toolUse.id, content: rate.reason, is_error: true },
      durationMs: Date.now() - startedAt,
      isError: true,
    };
  }

  let result: ToolResult;
  try {
    result = await tool.execute(toolUse.input, ctx);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    result = { isError: true, content: `Erro inesperado na execução do tool: ${msg}` };
  }

  // One-shot: delete the approval row whether real execution succeeded or
  // failed. A failed write doesn't grant a second free attempt — Claude
  // must redo the dry-run with possibly-adjusted input.
  await admin.from("pending_write_approvals").delete().eq("id", approval.id);

  const durationMs = Date.now() - startedAt;
  const capped = applySizeCap(result);

  await persistAudit({
    ctx,
    toolName: toolUse.name,
    input: toolUse.input,
    result: { content: capped.content, dry_run: false },
    isError: capped.isError,
    durationMs,
  });

  return {
    block: {
      type: "tool_result",
      tool_use_id: toolUse.id,
      content: capped.content as Anthropic.Messages.ToolResultBlockParam["content"],
      is_error: capped.isError,
    },
    durationMs,
    isError: capped.isError,
  };
}

function countWrites(toolUse: ExecuteToolUseInput["toolUse"]): number {
  if (toolUse.name !== "bulk_upsert_hubspot_objects") return 1;
  if (typeof toolUse.input !== "object" || toolUse.input === null) return 1;
  const records = (toolUse.input as { records?: unknown }).records;
  return Array.isArray(records) ? Math.max(1, records.length) : 1;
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
