import type Anthropic from "@anthropic-ai/sdk";
import { getToolResultMap, getToolResults, getToolUses } from "./message-blocks.ts";

// =============================================================================
// Sanitises an Anthropic message history before it is forwarded to
// `messages.create`. The persisted `messages` table can drift from the two
// invariants the API enforces, so every caller must run this sanitisation
// pass — see CONTEXT.md "Message history is sanitized in two passes ...".
//
// Four passes (composed in sequence):
//
//   1. collapseConsecutiveUserMessages — the API requires alternation between
//      user and assistant. A user retrying while the chat was stuck (or while
//      server-side state was being repaired across turns) can leave
//      consecutive user-role rows. We concatenate their blocks into one user
//      message.
//
//   2. repairOrphanToolUses — every assistant `tool_use` block must be paired
//      with a matching `tool_result` block in the immediately-following user
//      message. Mid-flight failures (stop=max_tokens, network drop, crash)
//      can leave orphans. We splice synthetic `tool_result` blocks with
//      `is_error: true` to close each pair.
//
//   3. dropInvalidToolResults — old approval flows can persist `tool_result`
//      blocks after a normal user message. We keep only results matching the
//      immediately previous assistant `tool_use`, dedupe them, and move them
//      before normal user text.
//
//   4. filterObsoleteAssistantPortalGuidance — old assistant turns may contain
//      pre-task-portal policy like "open another task/session". Portal target
//      is now server-bound to the task's active HubSpot connection, so those
//      stale assistant claims are removed before they can anchor new turns.
//
// Pure: the input array is not mutated. The DB rows the input was derived
// from never change either — the repair is request-shape only, so the UI
// keeps showing the original (potentially broken) history and the
// `IncompleteTurnBanner` keeps signalling when an orphan exists.
// =============================================================================

export function sanitizeAnthropicHistory(
  messages: Anthropic.Messages.MessageParam[],
): Anthropic.Messages.MessageParam[] {
  return dropInvalidToolResults(
    repairOrphanToolUses(
      collapseConsecutiveUserMessages(filterObsoleteAssistantPortalGuidance(messages)),
    ),
  );
}

function filterObsoleteAssistantPortalGuidance(
  messages: Anthropic.Messages.MessageParam[],
): Anthropic.Messages.MessageParam[] {
  const out: Anthropic.Messages.MessageParam[] = [];
  for (const msg of messages) {
    if (msg.role !== "assistant") {
      out.push(msg);
      continue;
    }

    const blocks = blocksOf(msg.content).filter((block) => {
      if (block.type !== "text") return true;
      return !isObsoletePortalGuidance(block.text);
    });

    if (blocks.length === 0) continue;
    out.push({ role: "assistant", content: blocks });
  }
  return out;
}

function isObsoletePortalGuidance(text: string): boolean {
  const normalized = text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

  return (
    normalized.includes("nao consigo alternar entre portais") ||
    normalized.includes("precisaria abrir uma task/sessao") ||
    normalized.includes("precisaria abrir outra task/sessao") ||
    normalized.includes("abrir uma task/sessao conectada a esse portal")
  );
}

function repairOrphanToolUses(
  history: Anthropic.Messages.MessageParam[],
): Anthropic.Messages.MessageParam[] {
  const out: Anthropic.Messages.MessageParam[] = [];
  for (let i = 0; i < history.length; i++) {
    const msg = history[i];

    if (msg.role !== "assistant") {
      out.push(msg);
      continue;
    }
    const toolUses = getToolUses(msg.content);
    if (toolUses.length === 0) {
      out.push(msg);
      continue;
    }

    const next = history[i + 1];
    const existingResults =
      next?.role === "user" ? getToolResultMap(next.content) : new Map();
    const missing = toolUses.filter((tu) => !existingResults.has(tu.id));

    out.push(msg);
    if (missing.length === 0) continue;

    const recoveryBlocks: Anthropic.Messages.ContentBlockParam[] = missing.map((tu) => ({
      type: "tool_result",
      tool_use_id: tu.id,
      content:
        "Execução do tool foi interrompida antes de completar (provavelmente o turno anterior bateu no limite de tokens). Pode reemitir a chamada — desta vez deve completar.",
      is_error: true,
    }));

    if (next && next.role === "user") {
      // Merge recovery blocks into the existing next user message and skip
      // its iteration — we already pushed the merged form. This replaces the
      // in-place mutation the route-local version did, keeping the function
      // pure for downstream callers.
      const nextBlocks = blocksOf(next.content);
      out.push({ role: "user", content: [...recoveryBlocks, ...nextBlocks] });
      i++;
    } else {
      // No following user message at all — append a fresh synthetic user
      // turn carrying just the recovery blocks.
      out.push({ role: "user", content: recoveryBlocks });
    }
  }
  return out;
}

function collapseConsecutiveUserMessages(
  messages: Anthropic.Messages.MessageParam[],
): Anthropic.Messages.MessageParam[] {
  const out: Anthropic.Messages.MessageParam[] = [];
  for (const msg of messages) {
    const last = out[out.length - 1];
    if (last && last.role === "user" && msg.role === "user") {
      const lastBlocks = blocksOf(last.content);
      const newBlocks = blocksOf(msg.content);
      out[out.length - 1] = { role: "user", content: [...lastBlocks, ...newBlocks] };
    } else {
      out.push(msg);
    }
  }
  return out;
}

function dropInvalidToolResults(
  messages: Anthropic.Messages.MessageParam[],
): Anthropic.Messages.MessageParam[] {
  const out: Anthropic.Messages.MessageParam[] = [];
  for (const msg of messages) {
    if (msg.role !== "user") {
      out.push(msg);
      continue;
    }

    const last = out[out.length - 1];
    const validToolUseIds =
      last?.role === "assistant"
        ? new Set(getToolUses(last.content).map((toolUse) => toolUse.id))
        : new Set<string>();
    const seenToolResultIds = new Set<string>();
    const resultBlocks: Anthropic.Messages.ContentBlockParam[] = [];
    const otherBlocks: Anthropic.Messages.ContentBlockParam[] = [];
    for (const block of blocksOf(msg.content)) {
      if (!isToolResultBlock(block)) {
        otherBlocks.push(block);
        continue;
      }
      if (!validToolUseIds.has(block.tool_use_id)) continue;
      if (seenToolResultIds.has(block.tool_use_id)) continue;
      seenToolResultIds.add(block.tool_use_id);
      resultBlocks.push(block);
    }
    const filteredBlocks = [...resultBlocks, ...otherBlocks];

    if (filteredBlocks.length === 0) continue;
    out.push({ role: "user", content: filteredBlocks });
  }
  return out;
}

function blocksOf(
  content: Anthropic.Messages.MessageParam["content"],
): Anthropic.Messages.ContentBlockParam[] {
  if (typeof content === "string") return [{ type: "text", text: content }];
  return content as Anthropic.Messages.ContentBlockParam[];
}

function isToolResultBlock(
  block: Anthropic.Messages.ContentBlockParam,
): block is Anthropic.Messages.ToolResultBlockParam {
  return getToolResults([block]).length === 1;
}
