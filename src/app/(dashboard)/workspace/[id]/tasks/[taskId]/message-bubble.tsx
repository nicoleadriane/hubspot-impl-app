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
      className="text-accent underline"
    >
      {children}
    </a>
  ),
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

  const align = isUser ? "items-end" : "items-start";
  const bubbleTone = isUser
    ? "bg-accent text-accent-text"
    : "bg-surface text-text-primary";

  return (
    <div className={`flex flex-col ${align} my-2 max-w-full`}>
      {(textBlocks.length > 0 || imageBlocks.length > 0) && (
        <div
          className={`max-w-[80%] ${bubbleTone} px-3 py-2 border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker`}
        >
          {imageBlocks.length > 0 && <MessageImages images={imageBlocks} />}
          {textBlocks.map((block, i) => (
            <div key={i} className="prose-chat text-[13px] leading-snug">
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
                {normalizeGfmTables(block.text)}
              </ReactMarkdown>
            </div>
          ))}
        </div>
      )}

      {(toolUseBlocks.length > 0 || serverToolUseBlocks.length > 0) && (
        <div className="w-full max-w-[80%] mt-1 space-y-1">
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

      <div className="text-[10px] text-text-disabled mt-0.5 px-1">
        {isUser ? "você" : "Claude"} · {formatTime(message.created_at)}
        {!isUser && message.costMicroUsd && message.costMicroUsd > 0
          ? ` · ${formatCost(message.costMicroUsd)}`
          : ""}
      </div>
    </div>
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
          className="h-auto max-h-64 w-auto max-w-[280px] object-contain border border-border-dark bg-bg"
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
    APPROVAL_GATED_TOOL_NAMES.has(toolName) &&
    !match.isError &&
    isDryRunPreview(match.content)
  ) {
    return "expired";
  }
  return match.isError ? "error" : "success";
}

const APPROVAL_GATED_TOOL_NAMES = new Set([
  "update_client_context",
  "create_hubspot_object",
  "update_hubspot_object",
  "bulk_upsert_hubspot_objects",
  "create_hubspot_property",
  "bulk_create_hubspot_properties",
]);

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
