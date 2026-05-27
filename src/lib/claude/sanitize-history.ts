import type Anthropic from "@anthropic-ai/sdk";
import { getToolResultMap, getToolUses } from "./message-blocks";

// =============================================================================
// Sanitises an Anthropic message history before it is forwarded to
// `messages.create`. The persisted `messages` table can drift from the two
// invariants the API enforces, so every caller must run this sanitisation
// pass — see CONTEXT.md "Message history is sanitized in two passes ...".
//
// Two passes (composed in sequence):
//
//   1. repairOrphanToolUses — every assistant `tool_use` block must be paired
//      with a matching `tool_result` block in the immediately-following user
//      message. Mid-flight failures (stop=max_tokens, network drop, crash)
//      can leave orphans. We splice synthetic `tool_result` blocks with
//      `is_error: true` to close each pair.
//
//   2. collapseConsecutiveUserMessages — the API requires alternation between
//      user and assistant. A user retrying while the chat was stuck (or while
//      server-side state was being repaired across turns) can leave
//      consecutive user-role rows. We concatenate their blocks into one user
//      message.
//
// Pure: the input array is not mutated. The DB rows the input was derived
// from never change either — the repair is request-shape only, so the UI
// keeps showing the original (potentially broken) history and the
// `IncompleteTurnBanner` keeps signalling when an orphan exists.
// =============================================================================

export function sanitizeAnthropicHistory(
  messages: Anthropic.Messages.MessageParam[],
): Anthropic.Messages.MessageParam[] {
  return collapseConsecutiveUserMessages(repairOrphanToolUses(messages));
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

function blocksOf(
  content: Anthropic.Messages.MessageParam["content"],
): Anthropic.Messages.ContentBlockParam[] {
  if (typeof content === "string") return [{ type: "text", text: content }];
  return content as Anthropic.Messages.ContentBlockParam[];
}
