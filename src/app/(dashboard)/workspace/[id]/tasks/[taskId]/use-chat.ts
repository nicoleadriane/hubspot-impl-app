"use client";

import { useCallback, useRef, useState } from "react";
import type { ChatEvent } from "@/lib/claude/chat-events";
import type { ChatImageAttachment } from "@/lib/claude/image-attachments";
import type { ToolPolicy } from "@/lib/claude/tools/policy";

// =============================================================================
// Streaming chat hook. Consumes the SSE stream from
// POST /api/tasks/[taskId]/messages and exposes:
//   - phase: "idle" | "sending" | "streaming" | "error"
//   - streamingText: live text accumulator for the in-progress assistant turn
//   - streamingToolCalls: names of tool_use blocks emitted during the
//     current turn (placeholder display until PR 6 lands proper cards)
//   - error: last error message
//   - sendMessage(content): kicks off a request; updates state as events arrive
//
// EventSource (browser SSE) does not support POST, so we use fetch() with a
// streaming ReadableStream reader and parse SSE chunks manually.
//
// On `done`, the hook calls onDone (typically router.refresh()) so the server
// component re-loads canonical messages from the DB. The streaming overlay
// state clears in the same callback to avoid double-render.
// =============================================================================

export type ChatPhase = "idle" | "sending" | "streaming" | "error";

export type StreamingToolCall = {
  toolUseId: string;
  name: string;
  input: unknown;
  assistantMessageId?: string;
  status: "running" | "success" | "error" | "pending_approval";
  result?: unknown;
  durationMs?: number;
  toolPolicy?: ToolPolicy;
  pendingApproval?: { expiresAt: string };
};

export type UseChatOptions = {
  taskId: string;
  onDone: () => void;
};

// Optional sidecar persisted on the user message row. Used today for prompt
// template provenance (D9 — `messages.metadata`). Kept open-ended so analytics
// or future flags can piggyback without a schema change.
export type SendMessageMetadata = Record<string, unknown>;

export function useChat({ taskId, onDone }: UseChatOptions) {
  const [phase, setPhase] = useState<ChatPhase>("idle");
  const [streamingText, setStreamingText] = useState("");
  const [streamingToolCalls, setStreamingToolCalls] = useState<StreamingToolCall[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Refs let the long-running stream reader mutate state without re-creating
  // the reader on each render.
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const resetStreamingState = useCallback(() => {
    setStreamingText("");
    setStreamingToolCalls([]);
  }, []);

  const sendRequest = useCallback(
    async (input: {
      content: string;
      metadata?: SendMessageMetadata;
      images?: ChatImageAttachment[];
      allowEmptyContent?: boolean;
    }) => {
      if (inFlightRef.current || phase === "sending" || phase === "streaming") return;
      const images = input.images ?? [];
      const metadata =
        input.metadata && Object.keys(input.metadata).length > 0
          ? input.metadata
          : undefined;
      const trimmed = input.content.trim();
      if (!trimmed && images.length === 0 && !(input.allowEmptyContent && metadata)) {
        return;
      }

      setPhase("sending");
      inFlightRef.current = true;
      setError(null);
      resetStreamingState();

      const controller = new AbortController();
      abortRef.current = controller;

      const payload: {
        content: string;
        metadata?: SendMessageMetadata;
        images?: ChatImageAttachment[];
      } = { content: trimmed };
      if (metadata) {
        payload.metadata = metadata;
      }
      if (images.length > 0) {
        payload.images = images;
      }

      let response: Response;
      try {
        response = await fetch(`/api/tasks/${taskId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } catch (err) {
        inFlightRef.current = false;
        setPhase("error");
        setError(err instanceof Error ? err.message : "Falha ao iniciar requisição.");
        return;
      }

      if (!response.ok || !response.body) {
        const text = await response.text().catch(() => "");
        inFlightRef.current = false;
        setPhase("error");
        setError(text || `Servidor retornou ${response.status}.`);
        return;
      }

      setPhase("streaming");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      let finished = false;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";

          for (const chunk of chunks) {
            const line = chunk.split("\n").find((l) => l.startsWith("data: "));
            if (!line) continue;
            const raw = line.slice(6).trim();
            if (!raw) continue;
            let event: unknown;
            try {
              event = JSON.parse(raw);
            } catch {
              continue;
            }
            handleEvent(event);
          }
        }
      } catch (err) {
        if (controller.signal.aborted) {
          // User cancelled — server keeps working, but client stops reading.
          inFlightRef.current = false;
          setPhase("idle");
        } else {
          inFlightRef.current = false;
          setPhase("error");
          setError(err instanceof Error ? err.message : "Erro no stream.");
        }
        return;
      }

      // Stream ended without explicit done — treat as finished anyway.
      onDoneInternal();

      function handleEvent(event: unknown) {
        if (typeof event !== "object" || event === null) return;
        const e = event as ChatEvent;

        switch (e.type) {
          case "content_block_delta": {
            const delta = e.delta;
            if (delta.type === "text_delta") {
              setStreamingText((prev) => prev + delta.text);
            }
            break;
          }
          case "message_stop": {
            // Reset accumulator for the next assistant turn (may follow if
            // tool_use triggered another round). The persisted turn appears
            // after onDone (which refetches from the server).
            setStreamingText("");
            break;
          }
          case "tool_executed": {
            const status: StreamingToolCall["status"] = e.is_error
              ? "error"
              : e.pendingApproval
                ? "pending_approval"
                : "success";
            setStreamingToolCalls((prev) => [
              ...prev,
              {
                toolUseId: e.tool_use_id,
                name: e.name,
                input: e.input,
                assistantMessageId: e.assistantMessageId,
                status,
                result: e.result,
                durationMs: e.durationMs,
                toolPolicy: e.toolPolicy,
                pendingApproval: e.pendingApproval,
              },
            ]);
            if (e.name === "create_workspace_file" && !e.is_error && !e.pendingApproval) {
              onDone();
            }
            break;
          }
          case "error": {
            setPhase("error");
            setError(e.message);
            break;
          }
          case "done": {
            onDoneInternal();
            break;
          }
          // All other ChatEvent variants (other Anthropic stream events +
          // turn_persisted) are ignored client-side. router.refresh on `done`
          // re-pulls canonical messages from the DB.
        }
      }

      function onDoneInternal() {
        if (finished) return;
        finished = true;
        abortRef.current = null;
        inFlightRef.current = false;
        setPhase("idle");
        resetStreamingState();
        onDone();
      }
    },
    [taskId, phase, onDone, resetStreamingState],
  );

  const sendMessage = useCallback(
    (
      content: string,
      metadata?: SendMessageMetadata,
      images: ChatImageAttachment[] = [],
    ) => {
      sendRequest({ content, metadata, images });
    },
    [sendRequest],
  );

  const sendApproval = useCallback(
    (metadata: SendMessageMetadata) => {
      sendRequest({ content: "", metadata, allowEmptyContent: true });
    },
    [sendRequest],
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return {
    phase,
    streamingText,
    streamingToolCalls,
    error,
    sendMessage,
    sendApproval,
    cancel,
  };
}
