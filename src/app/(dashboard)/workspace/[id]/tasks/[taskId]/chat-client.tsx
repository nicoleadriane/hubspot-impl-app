"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { ChatInput } from "./chat-input";
import { MessageList } from "./message-list";
import { useChat } from "./use-chat";
import type { MessageRow } from "./message-bubble";

// =============================================================================
// Client-side host for the Task chat. Owns streaming state via useChat; the
// canonical message list and pending approvals come from the Server Component
// (router.refresh() on every `done` event re-loads from the DB).
//
// onApprove / onReject are canned-message shortcuts: clicking the buttons on
// an approval card sends "Aprovado, prossiga." or "Cancelar." as a normal
// chat message. The server has no separate approve endpoint — D4-approval.
// =============================================================================

type Props = {
  taskId: string;
  messages: MessageRow[];
  approvalsByToolUseId: Record<string, { expiresAt: string }>;
};

export function ChatClient({ taskId, messages, approvalsByToolUseId }: Props) {
  const router = useRouter();

  const handleDone = useCallback(() => {
    router.refresh();
  }, [router]);

  const { phase, streamingText, streamingToolCalls, error, sendMessage, cancel } = useChat({
    taskId,
    onDone: handleDone,
  });

  const handleApprove = useCallback(() => sendMessage("Aprovado, prossiga."), [sendMessage]);
  const handleReject = useCallback(() => sendMessage("Cancelar."), [sendMessage]);

  return (
    <div className="flex flex-col h-[calc(100vh-180px)] min-h-[420px] bg-surface border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker">
      <MessageList
        messages={messages}
        approvalsByToolUseId={approvalsByToolUseId}
        streamingText={streamingText}
        streamingToolCalls={streamingToolCalls}
        onApprove={handleApprove}
        onReject={handleReject}
      />
      {error && (
        <div className="px-3 py-2 border-t border-t-warning bg-surface-raised text-[11px] text-warning">
          Erro: {error}
        </div>
      )}
      <ChatInput phase={phase} onSend={sendMessage} onCancel={cancel} />
    </div>
  );
}
