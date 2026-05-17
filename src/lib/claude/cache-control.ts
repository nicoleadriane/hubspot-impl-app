import type Anthropic from "@anthropic-ai/sdk";
import type { SystemPromptBlock } from "./system-prompt";

// =============================================================================
// Cache breakpoint application per plan D7.
//
// Anthropic supports up to 4 cache_control markers per request. We use them
// tier-cumulatively:
//   M1 — after persona + hubspot-reference (system block index 1)
//   M2 — last tool definition (in `tools` param)
//   M3 — after workspace + task blocks (system block index 3, the last)
//   M4 — penultimate message in `messages` array (only if length >= 2)
//
// All markers use 5-min ephemeral TTL. The pricing math (write 1.25x, read
// 0.1x, payoff at 1 cache read) favors 5-min in v1 with no production data.
// Promote M1/M2 to 1-hour after 4 weeks of measurement if hit rate > 80%
// AND average gap between calls in the same workspace > 5 min.
// =============================================================================

const EPHEMERAL = { type: "ephemeral" } as const;

// Apply M1 (after block index 1) and M3 (after the last block) to the
// system prompt array. Mutates and returns a new array; does not mutate
// the input.
export function applySystemPromptCacheMarkers(
  blocks: SystemPromptBlock[],
): SystemPromptBlock[] {
  if (blocks.length < 2) {
    // Defensive: a system prompt with fewer than 2 blocks is malformed
    // for our layout (we always have persona, reference, workspace, task).
    return blocks.map((b) => ({ ...b }));
  }

  return blocks.map((block, i) => {
    const isM1 = i === 1; // last block of camadas [1] + [1.5]
    const isM3 = i === blocks.length - 1; // last system block (task block)
    if (isM1 || isM3) {
      return { ...block, cache_control: EPHEMERAL };
    }
    return { ...block };
  });
}

// Apply M2 to the tool definitions array. cache_control on the last tool
// caches the tools param up to and including all tool definitions.
export function applyToolsCacheMarker<
  T extends Anthropic.Messages.ToolUnion,
>(tools: T[]): T[] {
  if (tools.length === 0) return tools;
  return tools.map((tool, i) => {
    if (i === tools.length - 1) {
      return { ...tool, cache_control: EPHEMERAL };
    }
    return { ...tool };
  });
}

// Apply M4 to the message history. Marks the LAST CONTENT BLOCK of the
// PENULTIMATE message. Skips entirely when length < 2 (no point in caching
// only the current turn's input). Mutates the content blocks of one message;
// callers should pass an array they own.
export function applyMessageHistoryCacheMarker(
  messages: Anthropic.Messages.MessageParam[],
): Anthropic.Messages.MessageParam[] {
  if (messages.length < 2) return messages;

  const penultimateIndex = messages.length - 2;
  const result = messages.map((m, i) => {
    if (i !== penultimateIndex) return m;

    // Anthropic accepts content as string OR ContentBlockParam[]. Cache
    // control only applies to typed blocks, so we coerce string content
    // into a single text block before marking.
    const content = typeof m.content === "string"
      ? [{ type: "text" as const, text: m.content }]
      : m.content;

    if (content.length === 0) return m;

    const lastIdx = content.length - 1;
    const newContent = content.map((block, j) => {
      if (j !== lastIdx) return block;
      return { ...block, cache_control: EPHEMERAL };
    });

    return { ...m, content: newContent };
  });

  return result;
}
