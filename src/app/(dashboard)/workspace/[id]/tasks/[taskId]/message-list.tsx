"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatImageAttachment } from "@/lib/claude/image-attachments";
import { getToolResultMap } from "@/lib/claude/message-blocks";
import { normalizeGfmTables } from "@/lib/markdown/normalize-gfm-tables";
import {
  MARKDOWN_COMPONENTS,
  MessageBubble,
  type MessageRow,
  type ToolResultLookup,
} from "./message-bubble";
import { ToolCard } from "./tool-card";
import type { ChatPhase, StreamingToolCall } from "./use-chat";

// =============================================================================
// Chronological message list. Synthetic tool_result rows are merged into the
// preceding assistant turn via a tool_use_id → result lookup map, so each
// "Claude turn" renders as a single visual unit (bubble + tool cards).
//
// Approvals come pre-paired from the Server Component (keyed by tool_use_id).
// Persisted tool cards pass their exact tool_use input to onApprove so the
// server can execute the reviewed input directly.
// =============================================================================

type Props = {
  messages: MessageRow[];
  approvalsByToolUseId: Record<string, { expiresAt: string }>;
  streamingText: string;
  streamingToolCalls: StreamingToolCall[];
  optimisticUserMessage: { text: string; images: ChatImageAttachment[] } | null;
  phase: ChatPhase;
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

export function MessageList({
  messages,
  approvalsByToolUseId,
  streamingText,
  streamingToolCalls,
  optimisticUserMessage,
  phase,
  approvalTargetPortal,
  approvalBusy,
  onApprove,
  onReject,
}: Props) {
  const endRef = useRef<HTMLDivElement | null>(null);

  // Walks synthetic user rows for their tool_result blocks, indexed by
  // tool_use_id so MessageBubble can merge them into the preceding assistant
  // turn at render time.
  const toolResults: ToolResultLookup = useMemo(() => {
    const map: ToolResultLookup = new Map();
    for (const m of messages) {
      if (m.role !== "user" || !m.synthetic) continue;
      for (const [id, block] of getToolResultMap(m.content)) {
        map.set(id, { content: block.content, isError: block.is_error === true });
      }
    }
    return map;
  }, [messages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, streamingText, streamingToolCalls.length, optimisticUserMessage]);

  const showEmptyState =
    messages.length === 0 &&
    !streamingText &&
    streamingToolCalls.length === 0 &&
    !optimisticUserMessage;

  return (
    <div className="flex-1 overflow-y-auto px-4 py-3 bg-bg">
      {showEmptyState && (
        <div className="text-center text-text-disabled text-[12px] mt-8">
          Pronto. Sobre o que vamos trabalhar?
        </div>
      )}

      {messages.map((m) => (
        <MessageBubble
          key={m.id}
          message={m}
          toolResults={toolResults}
          approvalsByToolUseId={approvalsByToolUseId}
          approvalTargetPortal={approvalTargetPortal}
          approvalBusy={approvalBusy}
          onApprove={onApprove}
          onReject={onReject}
        />
      ))}

      {optimisticUserMessage && (
        <OptimisticUserMessage
          text={optimisticUserMessage.text}
          images={optimisticUserMessage.images}
          failed={phase === "error"}
        />
      )}

      {(streamingText || streamingToolCalls.length > 0) && (
        <StreamingTurn
          text={streamingText}
          toolCalls={streamingToolCalls}
          approvalTargetPortal={approvalTargetPortal}
          approvalBusy={approvalBusy}
          onApprove={onApprove}
          onReject={onReject}
        />
      )}

      <div ref={endRef} />
    </div>
  );
}

function OptimisticUserMessage({
  text,
  images,
  failed,
}: {
  text: string;
  images: ChatImageAttachment[];
  failed: boolean;
}) {
  return (
    <div className="flex flex-col items-end my-2 max-w-full">
      <div
        className={`max-w-[80%] bg-accent text-accent-text px-3 py-2 border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker${
          failed ? " opacity-60" : ""
        }`}
      >
        {images.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {images.map((image, index) => (
              <Image
                key={`${image.name}-${index}`}
                src={`data:${image.mediaType};base64,${image.data}`}
                alt={image.name}
                width={220}
                height={160}
                unoptimized
                className="h-auto max-h-48 w-auto max-w-[220px] object-contain border border-border-dark bg-bg"
              />
            ))}
          </div>
        )}
        {text && (
          <div className="prose-chat text-[13px] leading-snug">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
              {normalizeGfmTables(text)}
            </ReactMarkdown>
          </div>
        )}
      </div>
      <div className="text-[10px] text-text-disabled mt-0.5 px-1">
        você · {failed ? "falhou" : "enviando…"}
      </div>
    </div>
  );
}

function StreamingTurn({
  text,
  toolCalls,
  approvalTargetPortal,
  approvalBusy,
  onApprove,
  onReject,
}: {
  text: string;
  toolCalls: StreamingToolCall[];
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
}) {
  return (
    <div className="flex flex-col items-start my-2 max-w-full">
      {text && (
        <div className="max-w-[80%] bg-surface text-text-primary px-3 py-2 border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker">
          <div className="prose-chat text-[13px] leading-snug">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
              {normalizeGfmTables(text)}
            </ReactMarkdown>
          </div>
        </div>
      )}
      {toolCalls.length > 0 && (
        <div className="w-full max-w-[80%] mt-1 space-y-1">
          {toolCalls.map((tc) => (
            <ToolCard
              key={tc.toolUseId}
              name={tc.name}
              input={tc.input ?? null}
              state={tc.status}
              result={tc.result}
              durationMs={tc.durationMs}
              toolPolicy={tc.toolPolicy}
              approval={
                tc.pendingApproval
                  ? {
                      expiresAt: tc.pendingApproval.expiresAt,
                      targetPortal: approvalTargetPortal ?? undefined,
                      busy: approvalBusy,
                      onApprove: () =>
                        onApprove(
                          tc.assistantMessageId
                            ? {
                                toolUseId: tc.toolUseId,
                                toolName: tc.name,
                                toolInput: tc.input,
                                assistantMessageId: tc.assistantMessageId,
                              }
                            : undefined,
                        ),
                      onReject,
                    }
                  : undefined
              }
            />
          ))}
        </div>
      )}
      <div className="text-[10px] text-text-disabled mt-0.5 px-1">
        Claude · digitando…
      </div>
    </div>
  );
}
