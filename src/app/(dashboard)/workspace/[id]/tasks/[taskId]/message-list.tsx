"use client";

import { useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { MessageBubble, type MessageRow } from "./message-bubble";
import type { StreamingToolCall } from "./use-chat";

// =============================================================================
// Renders the chronological list of messages plus an in-progress overlay for
// the assistant turn currently streaming.
//
// Auto-scrolls to the bottom on mount and whenever the list grows. A "back
// to top" affordance is deferred to PR 6+.
// =============================================================================

type Props = {
  messages: MessageRow[];
  streamingText: string;
  streamingToolCalls: StreamingToolCall[];
};

export function MessageList({ messages, streamingText, streamingToolCalls }: Props) {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, streamingText, streamingToolCalls.length]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-3 bg-bg">
      {messages.length === 0 && !streamingText && (
        <div className="text-center text-text-disabled text-[12px] mt-8">
          Pronto. Sobre o que vamos trabalhar?
        </div>
      )}

      {messages.map((m) => (
        <MessageBubble key={m.id} message={m} />
      ))}

      {(streamingText || streamingToolCalls.length > 0) && (
        <StreamingTurn text={streamingText} toolCalls={streamingToolCalls} />
      )}

      <div ref={endRef} />
    </div>
  );
}

function StreamingTurn({
  text,
  toolCalls,
}: {
  text: string;
  toolCalls: StreamingToolCall[];
}) {
  return (
    <div className="max-w-[80%] mr-auto my-2">
      <div className="bg-surface text-text-primary px-3 py-2 border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker">
        {text && (
          <div className="prose-chat text-[13px] leading-snug">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
          </div>
        )}
        {toolCalls.map((tc) => (
          <div key={tc.toolUseId} className="text-[11px] text-text-disabled italic mt-1">
            ↳ ferramenta executada: <span className="font-mono">{tc.name}</span>
            {tc.status === "error" && (
              <span className="text-warning ml-1">(erro)</span>
            )}
          </div>
        ))}
      </div>
      <div className="text-[10px] text-text-disabled mt-0.5 px-1">
        Claude · digitando…
      </div>
    </div>
  );
}
