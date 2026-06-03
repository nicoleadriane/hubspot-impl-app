import { createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recordAuditLog } from "./audit-log";
import type { Tool, ToolContext, ToolResult, ToolResultContent } from "./tools/types";
import { getToolPolicyForAudit, scopeApprovalToHubspotConnection } from "./tools/policy";
import { getToolUses } from "./message-blocks";

// =============================================================================
// Write Approval Gate — the single home of the write-tool safety story.
//
// Per CONTEXT.md "Pending Write Approval" + plan D4-approval:
//
//   1. Claude emits tool_use for a write tool. The gate FORCES dry_run=true on
//      the first attempt — defense in depth against prompt injection trying
//      to skip the preview step. The simulated request returns a preview;
//      the gate persists a pending_write_approvals row keyed by SHA-256 of
//      canonical JSON (the dry_run key is excluded from the hash so the
//      eventual real-execution attempt matches).
//
//   2. The user approves via the UI button. The server replays the same
//      tool_use with dry_run=false. The gate recomputes the hash, finds the
//      matching non-expired approval, checks the per-workspace rate limit
//      (100/min, 500/hour; bulk records count individually), runs the real
//      execution, and deletes the approval row one-shot.
//
// Two public functions cover the two callers:
//   - attemptWriteTool — used by the chat-loop executor. Returns a mode-
//     tagged union; the caller adapts to a tool_result block.
//   - pairApprovalsWithMessages — used by the chat Server Component to
//     decorate persisted tool_use blocks with their pending-approval state
//     for UI rendering. The hash stays 100% internal.
//
// Audit-log writes for both dry_run and real execution rows live here —
// the gate owns the entire write-tool observability surface.
// =============================================================================

// -- Internal config ---------------------------------------------------------

const APPROVAL_TTL_MS = 10 * 60_000;
const MINUTE_LIMIT = 100;
const HOUR_LIMIT = 500;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * 60_000;

// -- Public surface ----------------------------------------------------------

export type AttemptResult =
  | { mode: "dry_run"; preview: ToolResultContent; expiresAt: string; durationMs: number }
  | { mode: "executed"; result: ToolResultContent; durationMs: number }
  | { mode: "blocked"; reason: BlockedReason; message: string; durationMs: number };

export type BlockedReason =
  | "no_pending_approval"
  | "rate_limit_minute"
  | "rate_limit_hour";

export async function attemptWriteTool(input: {
  tool: Tool;
  toolUse: { id: string; name: string; input: unknown };
  ctx: ToolContext;
}): Promise<AttemptResult> {
  const startedAt = Date.now();
  const requestedReal =
    isObj(input.toolUse.input) &&
    (input.toolUse.input as { dry_run?: unknown }).dry_run === false;

  if (!requestedReal) {
    return runDryRun(input, startedAt);
  }
  return runReal(input, startedAt);
}

// Builds the tool_use_id → approval lookup the chat Server Component needs.
// The hash, the schema of `pending_write_approvals`, and the canonical-input
// shape all stay internal to the gate — the caller passes raw persisted
// messages and gets back a flat dict.
export async function pairApprovalsWithMessages(input: {
  workspaceId: string;
  hubspotConnectionId: string | null;
  messages: { id: string; role: string; content: unknown }[];
}): Promise<Record<string, { expiresAt: string }>> {
  const admin = createSupabaseAdminClient();
  const { data: pending } = await admin
    .from("pending_write_approvals")
    .select("claude_message_id, tool_name, input_hash, expires_at, hubspot_connection_id")
    .eq("workspace_id", input.workspaceId)
    .gt("expires_at", new Date().toISOString());

  if (!pending || pending.length === 0) return {};

  // Index by (message_id, tool_name, hash) for O(1) lookup per tool_use.
  const approvalIndex = new Map<string, string>();
  for (const row of pending) {
    if (
      row.hubspot_connection_id !== null &&
      row.hubspot_connection_id !== input.hubspotConnectionId
    ) {
      continue;
    }
    approvalIndex.set(
      approvalKey(row.claude_message_id, row.tool_name, row.input_hash),
      row.expires_at,
    );
  }

  const out: Record<string, { expiresAt: string }> = {};
  for (const message of input.messages) {
    if (message.role !== "assistant") continue;
    for (const toolUse of getToolUses(message.content)) {
      const hash = canonicalHash(toolUse.input);
      const expiresAt = approvalIndex.get(approvalKey(message.id, toolUse.name, hash));
      if (expiresAt) out[toolUse.id] = { expiresAt };
    }
  }
  return out;
}

// -- Dry-run path ------------------------------------------------------------

async function runDryRun(
  input: { tool: Tool; toolUse: { id: string; name: string; input: unknown }; ctx: ToolContext },
  startedAt: number,
): Promise<AttemptResult> {
  // Force dry_run=true regardless of caller-supplied value. Defense in depth.
  const forcedInput = isObj(input.toolUse.input)
    ? { ...(input.toolUse.input as Record<string, unknown>), dry_run: true }
    : { dry_run: true };

  const result = await safeExecute(input.tool, forcedInput, input.ctx);
  const durationMs = Date.now() - startedAt;

  if (result.isError) {
    await recordAuditLog({
      workspaceId: input.ctx.workspaceId,
      userId: input.ctx.userId,
      claudeMessageId: input.ctx.claudeMessageId,
      toolName: input.toolUse.name,
      input: input.toolUse.input,
      result: { content: result.content, dry_run: true },
      isError: true,
      durationMs,
      toolPolicy: getToolPolicyForAudit(input.toolUse.name),
    });
    return {
      mode: "blocked",
      reason: "no_pending_approval",
      message: typeof result.content === "string" ? result.content : "Erro na pré-visualização.",
      durationMs,
    };
  }

  // Persist approval row. A failed insert means no approval row exists,
  // so the next attempt will fall into the "no_pending_approval" branch
  // and Claude re-runs the preview — degraded but not broken.
  const hash = canonicalHash(input.toolUse.input);
  const expiresAt = new Date(Date.now() + APPROVAL_TTL_MS).toISOString();
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("pending_write_approvals").insert({
    workspace_id: input.ctx.workspaceId,
    hubspot_connection_id: hubspotApprovalConnectionId(input.toolUse.name, input.ctx),
    claude_message_id: input.ctx.claudeMessageId,
    tool_name: input.toolUse.name,
    input_hash: hash,
    expires_at: expiresAt,
  });
  if (error) {
    console.error("[pending_write_approvals] insert failed:", error.message);
  }

  await recordAuditLog({
    workspaceId: input.ctx.workspaceId,
    userId: input.ctx.userId,
    claudeMessageId: input.ctx.claudeMessageId,
    toolName: input.toolUse.name,
    input: input.toolUse.input,
    result: { content: result.content, dry_run: true },
    isError: false,
    durationMs,
    toolPolicy: getToolPolicyForAudit(input.toolUse.name),
  });

  return { mode: "dry_run", preview: result.content, expiresAt, durationMs };
}

// -- Real-execution path -----------------------------------------------------

async function runReal(
  input: { tool: Tool; toolUse: { id: string; name: string; input: unknown }; ctx: ToolContext },
  startedAt: number,
): Promise<AttemptResult> {
  const admin = createSupabaseAdminClient();
  const hash = canonicalHash(input.toolUse.input);
  const approvalConnectionId = hubspotApprovalConnectionId(input.toolUse.name, input.ctx);

  const approvalQuery = admin
    .from("pending_write_approvals")
    .select("id, expires_at")
    .eq("workspace_id", input.ctx.workspaceId)
    .eq("claude_message_id", input.ctx.claudeMessageId)
    .eq("tool_name", input.toolUse.name)
    .eq("input_hash", hash)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1);

  if (approvalConnectionId) {
    approvalQuery.eq("hubspot_connection_id", approvalConnectionId);
  } else {
    approvalQuery.is("hubspot_connection_id", null);
  }

  const { data: approval } = await approvalQuery.maybeSingle();

  if (!approval) {
    const message =
      "Pré-visualização expirou ou não foi encontrada para este input. Refaça o dry-run primeiro (chame o tool sem dry_run ou com dry_run: true) para gerar uma nova pré-visualização e aguardar nova aprovação.";
    const durationMs = Date.now() - startedAt;
    await recordAuditLog({
      workspaceId: input.ctx.workspaceId,
      userId: input.ctx.userId,
      claudeMessageId: input.ctx.claudeMessageId,
      toolName: input.toolUse.name,
      input: input.toolUse.input,
      result: { content: message },
      isError: true,
      durationMs,
      toolPolicy: getToolPolicyForAudit(input.toolUse.name),
    });
    return { mode: "blocked", reason: "no_pending_approval", message, durationMs };
  }

  // Rate limit BEFORE running. Bulk writes count records as N writes.
  const writeCount = countWrites(input.toolUse);
  const rate = await checkAndIncrementRate({ workspaceId: input.ctx.workspaceId, writeCount });
  if (!rate.ok) {
    const durationMs = Date.now() - startedAt;
    await recordAuditLog({
      workspaceId: input.ctx.workspaceId,
      userId: input.ctx.userId,
      claudeMessageId: input.ctx.claudeMessageId,
      toolName: input.toolUse.name,
      input: input.toolUse.input,
      result: { content: rate.message },
      isError: true,
      durationMs,
      toolPolicy: getToolPolicyForAudit(input.toolUse.name),
    });
    return { mode: "blocked", reason: rate.reason, message: rate.message, durationMs };
  }

  const result = await safeExecute(input.tool, input.toolUse.input, input.ctx);

  // One-shot: delete every matching approval row whether real execution
  // succeeded or failed. Repeated dry-runs can create duplicate pending rows
  // for the same hash; consuming all prevents a second approval click from
  // replaying the same write.
  const deleteQuery = admin
    .from("pending_write_approvals")
    .delete()
    .eq("workspace_id", input.ctx.workspaceId)
    .eq("claude_message_id", input.ctx.claudeMessageId)
    .eq("tool_name", input.toolUse.name)
    .eq("input_hash", hash);

  if (approvalConnectionId) {
    deleteQuery.eq("hubspot_connection_id", approvalConnectionId);
  } else {
    deleteQuery.is("hubspot_connection_id", null);
  }

  await deleteQuery;

  const durationMs = Date.now() - startedAt;
  await recordAuditLog({
    workspaceId: input.ctx.workspaceId,
    userId: input.ctx.userId,
    claudeMessageId: input.ctx.claudeMessageId,
    toolName: input.toolUse.name,
    input: input.toolUse.input,
    result: { content: result.content, dry_run: false },
    isError: result.isError,
    durationMs,
    toolPolicy: getToolPolicyForAudit(input.toolUse.name),
  });

  if (result.isError) {
    return {
      mode: "blocked",
      reason: "no_pending_approval",
      message: typeof result.content === "string" ? result.content : "Erro na execução real.",
      durationMs,
    };
  }
  return { mode: "executed", result: result.content, durationMs };
}

function hubspotApprovalConnectionId(toolName: string, ctx: ToolContext): string | null {
  return scopeApprovalToHubspotConnection(toolName) ? ctx.hubspotConnectionId : null;
}

// -- Canonical hash (internal) ----------------------------------------------

function canonicalHash(input: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonicalize(input))).digest("hex");
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isObj(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      if (key === "dry_run") continue;
      sorted[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

function approvalKey(messageId: string, toolName: string, hash: string): string {
  // Bell character as separator — won't appear in UUIDs, tool names, or
  // hex hashes, so concatenation collisions are structurally impossible.
  return `${messageId}${toolName}${hash}`;
}

// -- Rate limit (internal) ---------------------------------------------------

async function checkAndIncrementRate(input: {
  workspaceId: string;
  writeCount: number;
}): Promise<{ ok: true } | { ok: false; reason: BlockedReason; message: string }> {
  if (input.writeCount <= 0) return { ok: true };

  const admin = createSupabaseAdminClient();
  const now = Date.now();

  const { data: row } = await admin
    .from("workspace_rate_limits")
    .select("writes_this_minute, writes_this_hour, reset_minute_at, reset_hour_at")
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();

  let writesMin = row?.writes_this_minute ?? 0;
  let writesHour = row?.writes_this_hour ?? 0;
  let resetMinAt = row ? new Date(row.reset_minute_at).getTime() : now;
  let resetHourAt = row ? new Date(row.reset_hour_at).getTime() : now;

  if (now - resetMinAt >= MINUTE_MS) {
    writesMin = 0;
    resetMinAt = now;
  }
  if (now - resetHourAt >= HOUR_MS) {
    writesHour = 0;
    resetHourAt = now;
  }

  if (writesMin + input.writeCount > MINUTE_LIMIT) {
    const secondsUntilReset = Math.max(1, Math.ceil((resetMinAt + MINUTE_MS - now) / 1000));
    return {
      ok: false,
      reason: "rate_limit_minute",
      message: `Limite de ${MINUTE_LIMIT} writes/minuto atingido para este workspace. Aguarde ${secondsUntilReset}s antes de tentar novamente.`,
    };
  }
  if (writesHour + input.writeCount > HOUR_LIMIT) {
    const minutesUntilReset = Math.max(1, Math.ceil((resetHourAt + HOUR_MS - now) / MINUTE_MS));
    return {
      ok: false,
      reason: "rate_limit_hour",
      message: `Limite de ${HOUR_LIMIT} writes/hora atingido para este workspace. Aguarde ${minutesUntilReset}min.`,
    };
  }

  const { error } = await admin.from("workspace_rate_limits").upsert({
    workspace_id: input.workspaceId,
    writes_this_minute: writesMin + input.writeCount,
    writes_this_hour: writesHour + input.writeCount,
    reset_minute_at: new Date(resetMinAt).toISOString(),
    reset_hour_at: new Date(resetHourAt).toISOString(),
  });
  if (error) {
    // Fail open: a transient counter write should not block real work.
    console.error("[workspace_rate_limits] upsert failed:", error.message);
  }
  return { ok: true };
}

function countWrites(toolUse: { name: string; input: unknown }): number {
  if (!isObj(toolUse.input)) return 1;
  if (toolUse.name === "bulk_upsert_hubspot_objects") {
    const records = (toolUse.input as { records?: unknown }).records;
    return Array.isArray(records) ? Math.max(1, records.length) : 1;
  }
  if (toolUse.name === "bulk_create_hubspot_properties") {
    const properties = (toolUse.input as { properties?: unknown }).properties;
    return Array.isArray(properties) ? Math.max(1, properties.length) : 1;
  }
  return 1;
}

// -- Safe execution wrapper --------------------------------------------------

async function safeExecute(
  tool: Tool,
  input: unknown,
  ctx: ToolContext,
): Promise<ToolResult> {
  try {
    return await tool.execute(input, ctx);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { isError: true, content: `Erro inesperado na execução do tool: ${msg}` };
  }
}

function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
