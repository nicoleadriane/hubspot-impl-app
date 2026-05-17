"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ToolCard, type ToolCardState } from "./tool-card";

// =============================================================================
// Renders a single persisted message row.
//
// Behaviour:
//   - synthetic rows (tool_result wrappers): not rendered here — they merge
//     into the preceding assistant turn via the toolResults lookup map.
//   - user bubbles: blue, right-aligned, markdown allowed.
//   - assistant turns: gray bubble for text + ToolCard list below for each
//     tool_use block. The card state comes from the looked-up tool_result.
//
// Markdown tables wrap in an overflow-x scroll container so wide HubSpot
// schemas don't bleed past the bubble width.
// =============================================================================

export type MessageRow = {
  id: string;
  role: "user" | "assistant" | "system";
  content: unknown;
  synthetic: boolean;
  created_at: string;
};

export type ToolResultLookup = Map<
  string,
  { content: unknown; isError: boolean; durationMs?: number }
>;

type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content: unknown; is_error?: boolean }
  | { type: "document"; source: unknown };

const MARKDOWN_COMPONENTS = {
  table: ({ children, ...props }: React.ComponentProps<"table">) => (
    <div className="overflow-x-auto -mx-1 my-1">
      <table {...props} className="border-collapse">
        {children}
      </table>
    </div>
  ),
  th: ({ children, ...props }: React.ComponentProps<"th">) => (
    <th {...props} className="border border-border-dark px-2 py-1 bg-surface text-left">
      {children}
    </th>
  ),
  td: ({ children, ...props }: React.ComponentProps<"td">) => (
    <td {...props} className="border border-border-dark px-2 py-1 align-top">
      {children}
    </td>
  ),
  code: ({ children, ...props }: React.ComponentProps<"code">) => (
    <code {...props} className="font-mono text-[11px] bg-surface-raised px-1">
      {children}
    </code>
  ),
};

type MessageBubbleProps = {
  message: MessageRow;
  toolResults: ToolResultLookup;
  approvalsByToolUseId: Record<string, { expiresAt: string }>;
  onApprove: () => void;
  onReject: () => void;
};

export function MessageBubble({
  message,
  toolResults,
  approvalsByToolUseId,
  onApprove,
  onReject,
}: MessageBubbleProps) {
  if (message.synthetic) return null;

  const blocks: Block[] = Array.isArray(message.content) ? (message.content as Block[]) : [];
  const isUser = message.role === "user";
  const textBlocks = blocks.filter((b): b is Extract<Block, { type: "text" }> => b.type === "text");
  const toolUseBlocks = blocks.filter(
    (b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use",
  );

  const align = isUser ? "items-end" : "items-start";
  const bubbleTone = isUser
    ? "bg-accent text-accent-text"
    : "bg-surface text-text-primary";

  return (
    <div className={`flex flex-col ${align} my-2 max-w-full`}>
      {textBlocks.length > 0 && (
        <div
          className={`max-w-[80%] ${bubbleTone} px-3 py-2 border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker`}
        >
          {textBlocks.map((block, i) => (
            <div key={i} className="prose-chat text-[13px] leading-snug">
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
                {block.text}
              </ReactMarkdown>
            </div>
          ))}
        </div>
      )}

      {toolUseBlocks.length > 0 && (
        <div className="w-full max-w-[80%] mt-1 space-y-1">
          {toolUseBlocks.map((tu) => {
            const match = toolResults.get(tu.id);
            const approval = approvalsByToolUseId[tu.id];
            const state = deriveToolCardState(match, approval);
            return (
              <ToolCard
                key={tu.id}
                name={tu.name}
                input={tu.input}
                state={state}
                result={match?.content}
                durationMs={match?.durationMs}
                approval={
                  state === "pending_approval" && approval
                    ? { expiresAt: approval.expiresAt, onApprove, onReject }
                    : undefined
                }
              />
            );
          })}
        </div>
      )}

      <div className="text-[10px] text-text-disabled mt-0.5 px-1">
        {isUser ? "você" : "Claude"} · {formatTime(message.created_at)}
      </div>
    </div>
  );
}

function deriveToolCardState(
  match: { content: unknown; isError: boolean; durationMs?: number } | undefined,
  approval: { expiresAt: string } | undefined,
): ToolCardState {
  if (approval) {
    const expired = new Date(approval.expiresAt).getTime() <= Date.now();
    return expired ? "expired" : "pending_approval";
  }
  if (!match) return "running";
  return match.isError ? "error" : "success";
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
