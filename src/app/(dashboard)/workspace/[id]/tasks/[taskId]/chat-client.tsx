"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { ChatInput } from "./chat-input";
import { MessageList } from "./message-list";
import { TemplatesDrawer, type DrawerContextFile } from "./templates-drawer";
import { useChat, type SendMessageMetadata } from "./use-chat";
import type { MessageRow } from "./message-bubble";

// =============================================================================
// Client-side host for the Task chat. Owns:
//   - streaming state via useChat
//   - the chat input value (controlled — the templates drawer drops rendered
//     text in via the same setter)
//   - pending message metadata (e.g. { source: "template", template_id })
//     attached to the next user send, cleared if the input goes empty
//   - drawer open/close state
//
// onApprove sends the approved tool_use metadata alongside the human-visible
// approval text. The server executes that exact input through the approval
// gate, avoiding a fragile "Claude must reconstruct the same JSON" roundtrip.
// =============================================================================

type Props = {
  workspaceId: string;
  taskId: string;
  messages: MessageRow[];
  approvalsByToolUseId: Record<string, { expiresAt: string }>;
  contextFiles: DrawerContextFile[];
};

export function ChatClient({
  workspaceId,
  taskId,
  messages,
  approvalsByToolUseId,
  contextFiles,
}: Props) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [inputValue, setInputValue] = useState("");
  const [pendingMetadata, setPendingMetadata] =
    useState<SendMessageMetadata | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Optimistic user bubble — shown immediately on send, cleared once the
  // server-component refresh brings back the canonical messages list.
  // Clearing on `messages` prop change (not in onDone) avoids the empty
  // gap between router.refresh() firing and the new server render arriving.
  const [optimisticUserText, setOptimisticUserText] = useState<string | null>(null);
  const [prevMessages, setPrevMessages] = useState(messages);
  if (prevMessages !== messages) {
    setPrevMessages(messages);
    setOptimisticUserText(null);
  }

  const handleDone = useCallback(() => {
    router.refresh();
  }, [router]);

  const { phase, streamingText, streamingToolCalls, error, sendMessage, cancel } = useChat({
    taskId,
    onDone: handleDone,
  });

  const dispatchSend = useCallback(
    (content: string, metadata?: SendMessageMetadata) => {
      const trimmed = content.trim();
      if (!trimmed) return;
      setOptimisticUserText(trimmed);
      sendMessage(trimmed, metadata);
    },
    [sendMessage],
  );

  const updateInput = useCallback((next: string) => {
    setInputValue(next);
    if (next.trim().length === 0) {
      // Clearing the field also clears template provenance — the next message
      // will be authored from scratch.
      setPendingMetadata(null);
    }
  }, []);

  const submitCurrent = useCallback(() => {
    if (!inputValue.trim()) return;
    dispatchSend(inputValue, pendingMetadata ?? undefined);
    setInputValue("");
    setPendingMetadata(null);
  }, [inputValue, pendingMetadata, dispatchSend]);

  const handleApprove = useCallback(
    (approval?: {
      toolUseId: string;
      toolName: string;
      toolInput: unknown;
      assistantMessageId: string;
    }) => {
      dispatchSend(
        "Aprovado, prossiga.",
        approval
          ? {
              source: "tool_approval",
              tool_use_id: approval.toolUseId,
              tool_name: approval.toolName,
              tool_input: approval.toolInput,
              assistant_message_id: approval.assistantMessageId,
            }
          : undefined,
      );
    },
    [dispatchSend],
  );
  const handleReject = useCallback(() => dispatchSend("Cancelar."), [dispatchSend]);

  const handlePickTemplate = useCallback((rendered: string, templateId: string) => {
    setInputValue(rendered);
    setPendingMetadata({ source: "template", template_id: templateId });
    setDrawerOpen(false);
    // Defer focus until the textarea is rendered with the new value, so
    // setSelectionRange points at the end of the inserted content.
    queueMicrotask(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      const end = rendered.length;
      el.setSelectionRange(end, end);
    });
  }, []);

  return (
    <div className="flex flex-col h-[calc(100vh-180px)] min-h-[420px] bg-surface border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark outline outline-1 outline-border-darker">
      <MessageList
        messages={messages}
        approvalsByToolUseId={approvalsByToolUseId}
        streamingText={streamingText}
        streamingToolCalls={streamingToolCalls}
        optimisticUserText={optimisticUserText}
        phase={phase}
        onApprove={handleApprove}
        onReject={handleReject}
      />
      {error && (
        <div className="px-3 py-2 border-t border-t-warning bg-surface-raised text-[11px] text-warning">
          Erro: {error}
        </div>
      )}
      <ChatInput
        ref={textareaRef}
        value={inputValue}
        onChange={updateInput}
        phase={phase}
        onSubmit={submitCurrent}
        onCancel={cancel}
        onOpenTemplates={() => setDrawerOpen(true)}
      />
      <TemplatesDrawer
        open={drawerOpen}
        workspaceId={workspaceId}
        contextFiles={contextFiles}
        onClose={() => setDrawerOpen(false)}
        onPick={handlePickTemplate}
      />
    </div>
  );
}
