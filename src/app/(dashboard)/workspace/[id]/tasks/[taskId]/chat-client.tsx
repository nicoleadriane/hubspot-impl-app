"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  MAX_CHAT_IMAGES,
  MAX_CHAT_IMAGE_BYTES,
  isChatImageMediaType,
  type ChatImageAttachment,
} from "@/lib/claude/image-attachments";
import { TASK_KICKOFF_SOURCE } from "@/lib/claude/task-kickoff";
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
// onApprove sends only metadata for the reviewed tool_use. The server executes
// that exact input through the approval gate without adding a visible
// "Aprovado" chat message.
// =============================================================================

type Props = {
  workspaceId: string;
  taskId: string;
  messages: MessageRow[];
  approvalsByToolUseId: Record<string, { expiresAt: string }>;
  contextFiles: DrawerContextFile[];
  approvalTargetPortal: {
    label: string;
    typeLabel: string;
    hubId: string;
    multiplePortals: boolean;
  } | null;
  // First message built from the Task scope. Sent automatically once, only
  // while the chat is empty (the API also rejects it if a message exists).
  kickoffMessage?: string | null;
};

export function ChatClient({
  workspaceId,
  taskId,
  messages,
  approvalsByToolUseId,
  contextFiles,
  approvalTargetPortal,
  kickoffMessage = null,
}: Props) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [inputValue, setInputValue] = useState("");
  const [pendingMetadata, setPendingMetadata] =
    useState<SendMessageMetadata | null>(null);
  const [pendingImages, setPendingImages] = useState<ChatImageAttachment[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Optimistic user bubble — shown immediately on send, cleared once the
  // server-component refresh brings back the canonical messages list.
  // Clearing on `messages` prop change (not in onDone) avoids the empty
  // gap between router.refresh() firing and the new server render arriving.
  const [optimisticUserMessage, setOptimisticUserMessage] = useState<{
    text: string;
    images: ChatImageAttachment[];
  } | null>(null);
  const [prevMessages, setPrevMessages] = useState(messages);
  if (prevMessages !== messages) {
    setPrevMessages(messages);
    setOptimisticUserMessage(null);
  }

  const handleDone = useCallback(() => {
    router.refresh();
  }, [router]);

  const { phase, streamingText, streamingToolCalls, error, sendMessage, sendApproval, cancel } = useChat({
    taskId,
    onDone: handleDone,
  });

  const dispatchSend = useCallback(
    (
      content: string,
      metadata?: SendMessageMetadata,
      images: ChatImageAttachment[] = [],
    ) => {
      const trimmed = content.trim();
      if (!trimmed && images.length === 0) return;
      setOptimisticUserMessage({ text: trimmed, images });
      sendMessage(trimmed, metadata, images);
    },
    [sendMessage],
  );

  // Auto-start an empty Task with its scope. The ref guards against React
  // re-running the effect (e.g. Strict Mode) within the same page view.
  const kickoffSentRef = useRef(false);
  useEffect(() => {
    if (kickoffSentRef.current) return;
    if (!kickoffMessage || messages.length > 0 || phase !== "idle") return;
    kickoffSentRef.current = true;
    // Deferred: the send starts a network request (external system), not a
    // render-derived state update.
    queueMicrotask(() => dispatchSend(kickoffMessage, { source: TASK_KICKOFF_SOURCE }));
  }, [kickoffMessage, messages.length, phase, dispatchSend]);

  const updateInput = useCallback((next: string) => {
    setInputValue(next);
    if (next.trim().length === 0) {
      // Clearing the field also clears template provenance — the next message
      // will be authored from scratch.
      setPendingMetadata(null);
    }
  }, []);

  const submitCurrent = useCallback(() => {
    if (!inputValue.trim() && pendingImages.length === 0) return;
    dispatchSend(inputValue, pendingMetadata ?? undefined, pendingImages);
    setInputValue("");
    setPendingMetadata(null);
    setPendingImages([]);
    setImageError(null);
  }, [inputValue, pendingMetadata, pendingImages, dispatchSend]);

  const handleApprove = useCallback(
    (approval?: {
      toolUseId: string;
      toolName: string;
      toolInput: unknown;
      assistantMessageId: string;
    }) => {
      if (!approval) return;
      sendApproval({
        source: "tool_approval",
        tool_use_id: approval.toolUseId,
        tool_name: approval.toolName,
        tool_input: approval.toolInput,
        assistant_message_id: approval.assistantMessageId,
      });
    },
    [sendApproval],
  );
  const handleReject = useCallback(() => dispatchSend("Cancelar."), [dispatchSend]);

  const handleAddImages = useCallback(async (files: FileList) => {
    setImageError(null);

    const next: ChatImageAttachment[] = [];
    const availableSlots = MAX_CHAT_IMAGES - pendingImages.length;
    if (availableSlots <= 0) {
      setImageError(`Limite de ${MAX_CHAT_IMAGES} imagens por mensagem.`);
      return;
    }

    for (const file of Array.from(files).slice(0, availableSlots)) {
      if (!isChatImageMediaType(file.type)) {
        setImageError("Use imagens PNG, JPG, WebP ou GIF.");
        continue;
      }
      if (file.size > MAX_CHAT_IMAGE_BYTES) {
        setImageError(`Imagem muito grande. Limite: ${formatBytes(MAX_CHAT_IMAGE_BYTES)}.`);
        continue;
      }

      try {
        next.push(await readImageFile(file));
      } catch (err) {
        setImageError(err instanceof Error ? err.message : "Falha ao ler imagem.");
      }
    }

    if (files.length > availableSlots) {
      setImageError(`Limite de ${MAX_CHAT_IMAGES} imagens por mensagem.`);
    }
    if (next.length > 0) {
      setPendingImages((current) => [...current, ...next]);
    }
  }, [pendingImages.length]);

  const handleRemoveImage = useCallback((index: number) => {
    setPendingImages((current) => current.filter((_, i) => i !== index));
    setImageError(null);
  }, []);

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
    <div className="flex h-[calc(100vh-180px)] min-h-[420px] flex-col overflow-hidden rounded-xl border border-border bg-surface">
      <MessageList
        messages={messages}
        approvalsByToolUseId={approvalsByToolUseId}
        streamingText={streamingText}
        streamingToolCalls={streamingToolCalls}
        optimisticUserMessage={optimisticUserMessage}
        phase={phase}
        approvalTargetPortal={approvalTargetPortal}
        approvalBusy={phase === "sending" || phase === "streaming"}
        onApprove={handleApprove}
        onReject={handleReject}
      />
      {error && (
        <div role="alert" className="border-t border-danger/30 bg-danger-soft px-4 py-2 text-[13px] text-danger">
          Erro: {error}
        </div>
      )}
      <ChatInput
        ref={textareaRef}
        value={inputValue}
        onChange={updateInput}
        images={pendingImages}
        phase={phase}
        onSubmit={submitCurrent}
        onCancel={cancel}
        onOpenTemplates={() => setDrawerOpen(true)}
        onAddImages={handleAddImages}
        onRemoveImage={handleRemoveImage}
        imageError={imageError}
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

function readImageFile(file: File): Promise<ChatImageAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Falha ao ler imagem."));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Imagem inválida."));
        return;
      }
      const [, data] = reader.result.split(",", 2);
      if (!data) {
        reject(new Error("Imagem inválida."));
        return;
      }
      if (!isChatImageMediaType(file.type)) {
        reject(new Error("Tipo de imagem não suportado."));
        return;
      }
      resolve({
        name: file.name,
        mediaType: file.type,
        data,
        sizeBytes: file.size,
      });
    };
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
