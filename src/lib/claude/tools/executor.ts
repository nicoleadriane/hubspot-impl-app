import type Anthropic from "@anthropic-ai/sdk";
import { recordAuditLog } from "../audit-log";
import { attemptWriteTool } from "../write-approval-gate";
import { getToolPolicy, requiresHubspotConnection, routesThroughWriteGate } from "./policy";
import type { ToolPolicy } from "./policy";
import type { Tool, ToolContext, ToolResult, ToolResultBlock, ToolResultContent } from "./types";
import { MAX_TOOL_RESULT_BYTES } from "./types";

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
  toolPolicy?: ToolPolicy;
  // Populated when this execution was a dry-run that created (or refreshed)
  // a pending_write_approvals row. The chat loop forwards this to the SSE
  // client so the UI can render the [Aprovar]/[Rejeitar] card immediately
  // (without waiting for the next router.refresh).
  pendingApproval?: { expiresAt: string };
};

export async function executeToolUse(input: ExecuteToolUseInput): Promise<ExecutedToolResult> {
  const { toolUse, ctx, catalog } = input;
  const tool = catalog.find((t) => t.definition.name === toolUse.name);
  const toolPolicy = getToolPolicy(toolUse.name) ?? undefined;

  const startedAt = Date.now();

  if (!tool) {
    const content = `Tool "${toolUse.name}" não existe no catálogo. Tools disponíveis: ${catalog.map((t) => t.definition.name).join(", ")}.`;
    await recordAuditLog({
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      claudeMessageId: ctx.claudeMessageId,
      toolName: toolUse.name,
      input: toolUse.input,
      result: { content },
      isError: true,
      durationMs: Date.now() - startedAt,
      toolPolicy,
    });
    return {
      block: { type: "tool_result", tool_use_id: toolUse.id, content, is_error: true },
      durationMs: Date.now() - startedAt,
      isError: true,
      toolPolicy,
    };
  }

  if (requiresHubspotConnection(toolUse.name) && !ctx.hubspotConnectionId) {
    const content =
      "Esta entrega não tem portal HubSpot definido. Escolha o portal no cabeçalho do chat antes de executar tools HubSpot.";
    await recordAuditLog({
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      claudeMessageId: ctx.claudeMessageId,
      toolName: toolUse.name,
      input: toolUse.input,
      result: { content },
      isError: true,
      durationMs: Date.now() - startedAt,
      toolPolicy,
    });
    return {
      block: { type: "tool_result", tool_use_id: toolUse.id, content, is_error: true },
      durationMs: Date.now() - startedAt,
      isError: true,
      toolPolicy,
    };
  }

  if (routesThroughWriteGate(toolUse.name)) {
    return adaptGateResult(
      toolUse.id,
      toolPolicy,
      await attemptWriteTool({ tool, toolUse, ctx }),
    );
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

  await recordAuditLog({
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    claudeMessageId: ctx.claudeMessageId,
    toolName: toolUse.name,
    input: toolUse.input,
    result: { content: capped.content },
    isError: capped.isError,
    durationMs,
    toolPolicy,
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
    toolPolicy,
  };
}

// Converts the gate's mode-tagged AttemptResult into the chat-loop's
// tool_result block shape. dry_run is NOT an error (it produced a preview
// for the user); blocked IS an error (the loop must surface the reason to
// Claude so it can re-prompt or back off).
function adaptGateResult(
  toolUseId: string,
  toolPolicy: ToolPolicy | undefined,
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
        toolPolicy,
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
        toolPolicy,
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
        toolPolicy,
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
