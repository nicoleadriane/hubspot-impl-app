"use client";

import Image from "next/image";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  getImageBlocks,
  getServerToolUses,
  getTextBlocks,
  getToolUses,
  getWebSearchResults,
  type ImageBlock,
} from "@/lib/claude/message-blocks";
import { routesThroughWriteGate } from "@/lib/claude/tools/policy";
import { normalizeGfmTables } from "@/lib/markdown/normalize-gfm-tables";
import { formatCost } from "@/lib/format/cost";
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
  costMicroUsd?: number;
};

export type ToolResultLookup = Map<
  string,
  { content: unknown; isError: boolean; durationMs?: number }
>;

export const MARKDOWN_COMPONENTS = {
  // All Claude-generated links open in a new tab. The chat is the user's
  // primary surface; navigating away mid-conversation breaks the flow.
  a: ({ children, href, ...props }: React.ComponentProps<"a">) => (
    <a
      {...props}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent font-medium hover:underline"
    >
      {children}
    </a>
  ),
  table: ({ children, ...props }: React.ComponentProps<"table">) => (
    <div className="my-2 overflow-x-auto rounded-lg border border-border">
      <table {...props} className="w-full border-collapse text-[13px]">
        {children}
      </table>
    </div>
  ),
  th: ({ children, ...props }: React.ComponentProps<"th">) => (
    <th {...props} className="border-b border-border bg-surface-raised px-3 py-2 text-left font-medium">
      {children}
    </th>
  ),
  td: ({ children, ...props }: React.ComponentProps<"td">) => (
    <td {...props} className="border-b border-border px-3 py-2 align-top">
      {children}
    </td>
  ),
  code: ({ children, ...props }: React.ComponentProps<"code">) => (
    <code {...props} className="rounded bg-surface-raised px-1.5 py-0.5 font-mono text-sm">
      {children}
    </code>
  ),
};

type MessageBubbleProps = {
  message: MessageRow;
  toolResults: ToolResultLookup;
  approvalsByToolUseId: Record<string, { expiresAt: string }>;
  approvalTargetPortal: {
    label: string;
    typeLabel: string;
    hubId: string;
    multiplePortals: boolean;
  } | null;
  approvalBusy: boolean;
  onApprove: (approval?: {
    toolUseId: string;
    toolName: string;
    toolInput: unknown;
    assistantMessageId: string;
  }) => void;
  onReject: () => void;
};

export function MessageBubble({
  message,
  toolResults,
  approvalsByToolUseId,
  approvalTargetPortal,
  approvalBusy,
  onApprove,
  onReject,
}: MessageBubbleProps) {
  if (message.synthetic) return null;

  const isUser = message.role === "user";
  const textBlocks = getTextBlocks(message.content);
  const imageBlocks = getImageBlocks(message.content);
  const toolUseBlocks = getToolUses(message.content);
  const serverToolUseBlocks = getServerToolUses(message.content);
  const webSearchResults = getWebSearchResults(message.content);

  return (
    <div className={`my-4 flex max-w-full gap-3 ${isUser ? "justify-end" : ""}`}>
      {!isUser && <AssistantAvatar />}
      <div
        className={`flex min-w-0 flex-col ${isUser ? "max-w-[80%] items-end" : "flex-1 items-start"}`}
      >
      {(textBlocks.length > 0 || imageBlocks.length > 0) && (
        <div className={isUser ? USER_BUBBLE : "max-w-full"}>
          {imageBlocks.length > 0 && <MessageImages images={imageBlocks} />}
          {textBlocks.map((block, i) => (
            <div key={i} className="prose-chat text-sm leading-relaxed">
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
                {normalizeGfmTables(block.text)}
              </ReactMarkdown>
            </div>
          ))}
        </div>
      )}

      {(toolUseBlocks.length > 0 || serverToolUseBlocks.length > 0) && (
        <div className="mt-2 w-full space-y-2">
          {toolUseBlocks.map((tu) => {
            const match = toolResults.get(tu.id);
            const approval = approvalsByToolUseId[tu.id];
            const state = deriveToolCardState(tu.name, match, approval);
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
                    ? {
                        expiresAt: approval.expiresAt,
                        targetPortal: approvalTargetPortal ?? undefined,
                        busy: approvalBusy,
                        onApprove: () =>
                          onApprove({
                            toolUseId: tu.id,
                            toolName: tu.name,
                            toolInput: tu.input,
                            assistantMessageId: message.id,
                          }),
                        onReject,
                      }
                    : undefined
                }
              />
            );
          })}
          {serverToolUseBlocks.map((stu) => {
            // Hosted tool result lives in the SAME message content array,
            // paired by tool_use_id. No synthetic row, no approval handshake.
            const result = webSearchResults.find((r) => r.tool_use_id === stu.id);
            const isError = isServerToolError(result?.content);
            const state: ToolCardState = !result ? "running" : isError ? "error" : "success";
            return (
              <ToolCard
                key={stu.id}
                name={stu.name}
                input={stu.input}
                state={state}
                result={result?.content}
              />
            );
          })}
        </div>
      )}

      <div className="mt-1 px-1 text-xs text-text-muted">
        {isUser ? "Você" : "Claude"} · {formatTime(message.created_at)}
        {!isUser && message.costMicroUsd && message.costMicroUsd > 0
          ? ` · ${formatCost(message.costMicroUsd)}`
          : ""}
      </div>
      </div>
    </div>
  );
}

export const USER_BUBBLE =
  "rounded-2xl rounded-br-md bg-accent-soft px-4 py-2.5 text-text-primary";

export function AssistantAvatar() {
  return (
    <span
      aria-hidden
      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-semibold text-accent-text"
    >
      C
    </span>
  );
}

function MessageImages({ images }: { images: ImageBlock[] }) {
  return (
    <div className="mb-2 flex flex-wrap gap-2">
      {images.map((image, index) => (
        <Image
          key={`${image.source.media_type}-${index}`}
          src={`data:${image.source.media_type};base64,${image.source.data}`}
          alt="Imagem enviada"
          width={280}
          height={200}
          unoptimized
          className="h-auto max-h-64 w-auto max-w-[280px] object-contain rounded-lg border border-border bg-bg"
        />
      ))}
    </div>
  );
}

function deriveToolCardState(
  toolName: string,
  match: { content: unknown; isError: boolean; durationMs?: number } | undefined,
  approval: { expiresAt: string } | undefined,
): ToolCardState {
  if (approval) {
    const expired = new Date(approval.expiresAt).getTime() <= Date.now();
    return expired ? "expired" : "pending_approval";
  }
  if (!match) return "running";
  if (
    routesThroughWriteGate(toolName) &&
    !match.isError &&
    isDryRunPreview(match.content)
  ) {
    return "expired";
  }
  return match.isError ? "error" : "success";
}

function isDryRunPreview(content: unknown): boolean {
  if (typeof content === "string") {
    return (
      content.includes("Pré-visualização") ||
      content.includes("nada foi gravado ainda") ||
      content.includes("Use o botão **Aprovar**")
    );
  }
  if (!Array.isArray(content)) return false;
  return content.some((block) => {
    if (typeof block !== "object" || block === null) return false;
    const text = (block as { text?: unknown }).text;
    return typeof text === "string" && isDryRunPreview(text);
  });
}

function isServerToolError(content: unknown): boolean {
  return (
    content !== undefined &&
    !Array.isArray(content) &&
    typeof content === "object" &&
    content !== null &&
    "type" in content &&
    (content as { type?: unknown }).type === "web_search_tool_result_error"
  );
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
