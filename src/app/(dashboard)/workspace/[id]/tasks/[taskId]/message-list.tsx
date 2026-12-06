"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatImageAttachment } from "@/lib/claude/image-attachments";
import { getToolResultMap } from "@/lib/claude/message-blocks";
import { normalizeGfmTables } from "@/lib/markdown/normalize-gfm-tables";
import {
  AssistantAvatar,
  MARKDOWN_COMPONENTS,
  MessageBubble,
  type MessageRow,
  type ToolResultLookup,
  USER_BUBBLE,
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
    <div className="flex-1 overflow-y-auto bg-surface px-6 py-4">
      {showEmptyState && (
        <div className="mt-10 text-center text-sm text-text-muted">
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
    <div className="my-4 flex max-w-full flex-col items-end">
      <div className={`max-w-[80%] ${USER_BUBBLE}${failed ? " opacity-60" : ""}`}>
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
                className="h-auto max-h-48 w-auto max-w-[220px] object-contain rounded-lg border border-border bg-bg"
              />
            ))}
          </div>
        )}
        {text && (
          <div className="prose-chat text-sm leading-relaxed">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
              {normalizeGfmTables(text)}
            </ReactMarkdown>
          </div>
        )}
      </div>
      <div className="mt-1 px-1 text-xs text-text-muted">
        Você · {failed ? "falhou" : "enviando…"}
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
    <div className="my-4 flex max-w-full gap-3">
      <AssistantAvatar />
      <div className="flex min-w-0 flex-1 flex-col items-start">
      {text && (
        <div className="max-w-full">
          <div className="prose-chat text-sm leading-relaxed">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
              {normalizeGfmTables(text)}
            </ReactMarkdown>
          </div>
        </div>
      )}
      {toolCalls.length > 0 && (
        <div className="mt-2 w-full space-y-2">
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
      <div className="mt-1 px-1 text-xs text-text-muted">Claude · escrevendo…</div>
      </div>
    </div>
  );
}
