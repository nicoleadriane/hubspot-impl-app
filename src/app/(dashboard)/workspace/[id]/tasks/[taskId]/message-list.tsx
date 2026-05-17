"use client";

import { useEffect, useMemo, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  MARKDOWN_COMPONENTS,
  MessageBubble,
  type MessageRow,
  type ToolResultLookup,
} from "./message-bubble";
import { ToolCard } from "./tool-card";
import type { StreamingToolCall } from "./use-chat";

// =============================================================================
// Chronological message list. Synthetic tool_result rows are merged into the
// preceding assistant turn via a tool_use_id → result lookup map, so each
// "Claude turn" renders as a single visual unit (bubble + tool cards).
//
// Approvals come pre-paired from the Server Component (keyed by tool_use_id);
// onApprove / onReject are global callbacks that send canned messages.
// =============================================================================

type Props = {
  messages: MessageRow[];
  approvalsByToolUseId: Record<string, { expiresAt: string }>;
  streamingText: string;
  streamingToolCalls: StreamingToolCall[];
  onApprove: () => void;
  onReject: () => void;
};

export function MessageList({
  messages,
  approvalsByToolUseId,
  streamingText,
  streamingToolCalls,
  onApprove,
  onReject,
}: Props) {
  const endRef = useRef<HTMLDivElement | null>(null);

  // Build the tool_result lookup map once per messages change. Walks synthetic
  // user rows, extracts tool_result blocks, indexes by tool_use_id.
  const toolResults: ToolResultLookup = useMemo(() => {
    const map: ToolResultLookup = new Map();
    for (const m of messages) {
      if (m.role !== "user" || !m.synthetic) continue;
      const blocks = Array.isArray(m.content) ? (m.content as unknown[]) : [];
      for (const raw of blocks) {
        if (typeof raw !== "object" || raw === null) continue;
        const b = raw as { type?: string; tool_use_id?: unknown; content?: unknown; is_error?: unknown };
        if (b.type !== "tool_result" || typeof b.tool_use_id !== "string") continue;
        map.set(b.tool_use_id, {
          content: b.content,
          isError: b.is_error === true,
        });
      }
    }
    return map;
  }, [messages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, streamingText, streamingToolCalls.length]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-3 bg-bg">
      {messages.length === 0 && !streamingText && streamingToolCalls.length === 0 && (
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
          onApprove={onApprove}
          onReject={onReject}
        />
      ))}

      {(streamingText || streamingToolCalls.length > 0) && (
        <StreamingTurn
          text={streamingText}
          toolCalls={streamingToolCalls}
          onApprove={onApprove}
          onReject={onReject}
        />
      )}

      <div ref={endRef} />
    </div>
  );
}

function StreamingTurn({
  text,
  toolCalls,
  onApprove,
  onReject,
}: {
  text: string;
  toolCalls: StreamingToolCall[];
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <div className="flex flex-col items-start my-2 max-w-full">
      {text && (
        <div className="max-w-[80%] bg-surface text-text-primary px-3 py-2 border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker">
          <div className="prose-chat text-[13px] leading-snug">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
              {text}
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
              approval={
                tc.pendingApproval
                  ? { expiresAt: tc.pendingApproval.expiresAt, onApprove, onReject }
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
