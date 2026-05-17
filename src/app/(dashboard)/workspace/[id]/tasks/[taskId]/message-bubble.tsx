"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// =============================================================================
// Renders a single persisted message row. PR 5 supports:
//   - text bubbles (user + assistant) with markdown
//   - tool_use placeholder line ("[Ferramenta: name]") — proper cards in PR 6
//   - synthetic tool_result rows as collapsed "[Ferramentas executadas]"
// =============================================================================

export type MessageRow = {
  id: string;
  role: "user" | "assistant" | "system";
  content: unknown; // jsonb: array of Anthropic content blocks
  synthetic: boolean;
  created_at: string;
};

type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content: unknown; is_error?: boolean }
  | { type: "document"; source: unknown };

export function MessageBubble({ message }: { message: MessageRow }) {
  const blocks: Block[] = Array.isArray(message.content) ? (message.content as Block[]) : [];

  if (message.synthetic) {
    // PR 5 placeholder for tool_result rows; PR 6 replaces with proper cards.
    const toolNames = blocks
      .filter((b): b is Extract<Block, { type: "tool_result" }> => b.type === "tool_result")
      .length;
    return (
      <div className="text-[11px] text-text-disabled italic px-2 py-1 my-1 bg-surface-raised border border-border-dark">
        Ferramentas executadas ({toolNames}) — cards detalhados chegam no próximo release.
      </div>
    );
  }

  const isUser = message.role === "user";
  const align = isUser ? "ml-auto" : "mr-auto";
  const tone = isUser
    ? "bg-accent text-accent-text"
    : "bg-surface text-text-primary";

  return (
    <div className={`max-w-[80%] ${align} my-2`}>
      <div
        className={`${tone} px-3 py-2 border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker`}
      >
        {blocks.map((block, i) => (
          <BlockRender key={i} block={block} />
        ))}
      </div>
      <div className="text-[10px] text-text-disabled mt-0.5 px-1">
        {isUser ? "você" : "Claude"} · {formatTime(message.created_at)}
      </div>
    </div>
  );
}

function BlockRender({ block }: { block: Block }) {
  switch (block.type) {
    case "text":
      return (
        <div className="prose-chat text-[13px] leading-snug">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{block.text}</ReactMarkdown>
        </div>
      );
    case "tool_use":
      return (
        <div className="text-[11px] text-text-disabled italic mt-1">
          ↳ chamando ferramenta: <span className="font-mono">{block.name}</span>
        </div>
      );
    case "tool_result":
    case "document":
      // Tool_result blocks live in synthetic user messages and are rendered
      // by the synthetic placeholder above. Document blocks are PDF
      // attachments — silent here; Claude has the file in context.
      return null;
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}
