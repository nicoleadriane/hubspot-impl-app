// =============================================================================
// Message-content introspection. CONTEXT.md invariant: every consumer that
// reads `messages.content` jsonb routes through this module — no inline
// narrowing of `unknown` blocks anywhere else in the tree.
//
// Permissive parsing: unknown block types just don't match any accessor.
// If Anthropic adds a `thinking` block tomorrow, current callsites keep
// working untouched; we add `getThinkingBlocks` when a consumer needs it.
//
// Accessors are O(N) per call; messages have < 50 blocks even in long
// turns, so the simplicity-over-batching trade-off is comfortable.
// =============================================================================

export type TextBlock = { type: "text"; text: string };
export type ToolUseBlock = { type: "tool_use"; id: string; name: string; input: unknown };
export type ToolResultBlock = {
  type: "tool_result";
  tool_use_id: string;
  content: unknown;
  is_error?: boolean;
};
export type ServerToolUseBlock = {
  type: "server_tool_use";
  id: string;
  name: string;
  input: unknown;
};
export type WebSearchToolResultBlock = {
  type: "web_search_tool_result";
  tool_use_id: string;
  content: unknown;
};
export type DocumentBlock = { type: "document"; source: unknown };
export type ImageBlock = {
  type: "image";
  source: {
    type: "base64";
    media_type: string;
    data: string;
  };
};

export type MessageBlock =
  | TextBlock
  | ToolUseBlock
  | ToolResultBlock
  | ServerToolUseBlock
  | WebSearchToolResultBlock
  | DocumentBlock
  | ImageBlock;

// -- Primitive accessors -----------------------------------------------------

export function getTextBlocks(content: unknown): TextBlock[] {
  const out: TextBlock[] = [];
  for (const raw of arrayOf(content)) {
    if (isObj(raw) && raw.type === "text" && typeof raw.text === "string") {
      out.push({ type: "text", text: raw.text });
    }
  }
  return out;
}

export function getImageBlocks(content: unknown): ImageBlock[] {
  const out: ImageBlock[] = [];
  for (const raw of arrayOf(content)) {
    if (!isObj(raw) || raw.type !== "image" || !isObj(raw.source)) continue;
    const source = raw.source;
    if (
      source.type === "base64" &&
      typeof source.media_type === "string" &&
      typeof source.data === "string"
    ) {
      out.push({
        type: "image",
        source: {
          type: "base64",
          media_type: source.media_type,
          data: source.data,
        },
      });
    }
  }
  return out;
}

export function getToolUses(content: unknown): ToolUseBlock[] {
  const out: ToolUseBlock[] = [];
  for (const raw of arrayOf(content)) {
    if (
      isObj(raw) &&
      raw.type === "tool_use" &&
      typeof raw.id === "string" &&
      typeof raw.name === "string"
    ) {
      out.push({ type: "tool_use", id: raw.id, name: raw.name, input: raw.input });
    }
  }
  return out;
}

export function getToolResults(content: unknown): ToolResultBlock[] {
  const out: ToolResultBlock[] = [];
  for (const raw of arrayOf(content)) {
    if (isObj(raw) && raw.type === "tool_result" && typeof raw.tool_use_id === "string") {
      out.push({
        type: "tool_result",
        tool_use_id: raw.tool_use_id,
        content: raw.content,
        is_error: raw.is_error === true,
      });
    }
  }
  return out;
}

export function getServerToolUses(content: unknown): ServerToolUseBlock[] {
  const out: ServerToolUseBlock[] = [];
  for (const raw of arrayOf(content)) {
    if (
      isObj(raw) &&
      raw.type === "server_tool_use" &&
      typeof raw.id === "string" &&
      typeof raw.name === "string"
    ) {
      out.push({ type: "server_tool_use", id: raw.id, name: raw.name, input: raw.input });
    }
  }
  return out;
}

export function getWebSearchResults(content: unknown): WebSearchToolResultBlock[] {
  const out: WebSearchToolResultBlock[] = [];
  for (const raw of arrayOf(content)) {
    if (
      isObj(raw) &&
      raw.type === "web_search_tool_result" &&
      typeof raw.tool_use_id === "string"
    ) {
      out.push({
        type: "web_search_tool_result",
        tool_use_id: raw.tool_use_id,
        content: raw.content,
      });
    }
  }
  return out;
}

// -- Convenience helpers -----------------------------------------------------

// Builds a tool_use_id → tool_result lookup over the blocks. Used to merge
// synthetic user rows (which carry tool_result blocks) back into the prior
// assistant turn at render time.
export function getToolResultMap(content: unknown): Map<string, ToolResultBlock> {
  const map = new Map<string, ToolResultBlock>();
  for (const result of getToolResults(content)) {
    map.set(result.tool_use_id, result);
  }
  return map;
}

// Concatenates text blocks into a single preview string. Used by the
// list-of-messages views and any analytics that needs a one-line summary
// without rendering markdown.
export function previewText(content: unknown): string {
  return getTextBlocks(content)
    .map((b) => b.text)
    .join("\n")
    .trim();
}

// -- Internal helpers --------------------------------------------------------

function arrayOf(content: unknown): unknown[] {
  return Array.isArray(content) ? content : [];
}

function isObj(value: unknown): value is { type?: unknown; [k: string]: unknown } {
  return typeof value === "object" && value !== null;
}
