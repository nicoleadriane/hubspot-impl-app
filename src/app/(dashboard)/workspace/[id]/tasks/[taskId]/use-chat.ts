"use client";

import { useCallback, useRef, useState } from "react";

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
  status: "running" | "success" | "error" | "pending_approval";
  result?: unknown;
  durationMs?: number;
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

  const resetStreamingState = useCallback(() => {
    setStreamingText("");
    setStreamingToolCalls([]);
  }, []);

  const sendMessage = useCallback(
    async (content: string, metadata?: SendMessageMetadata) => {
      if (phase === "sending" || phase === "streaming") return;
      const trimmed = content.trim();
      if (!trimmed) return;

      setPhase("sending");
      setError(null);
      resetStreamingState();

      const controller = new AbortController();
      abortRef.current = controller;

      const payload: { content: string; metadata?: SendMessageMetadata } = { content: trimmed };
      if (metadata && Object.keys(metadata).length > 0) {
        payload.metadata = metadata;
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
        setPhase("error");
        setError(err instanceof Error ? err.message : "Falha ao iniciar requisição.");
        return;
      }

      if (!response.ok || !response.body) {
        const text = await response.text().catch(() => "");
        setPhase("error");
        setError(text || `Servidor retornou ${response.status}.`);
        return;
      }

      setPhase("streaming");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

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
          setPhase("idle");
        } else {
          setPhase("error");
          setError(err instanceof Error ? err.message : "Erro no stream.");
        }
        return;
      }

      // Stream ended without explicit done — treat as finished anyway.
      onDoneInternal();

      function handleEvent(event: unknown) {
        if (typeof event !== "object" || event === null) return;
        const e = event as { type?: string; [k: string]: unknown };

        switch (e.type) {
          case "content_block_delta": {
            const delta = e.delta as { type?: string; text?: string } | undefined;
            if (delta?.type === "text_delta" && typeof delta.text === "string") {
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
            const toolUseId = e.tool_use_id as string;
            const name = e.name as string;
            const isError = Boolean(e.is_error);
            const input = e.input;
            const result = e.result;
            const durationMs = typeof e.durationMs === "number" ? e.durationMs : undefined;
            const pendingRaw = e.pendingApproval as { expiresAt?: unknown } | undefined;
            const pendingApproval =
              pendingRaw && typeof pendingRaw.expiresAt === "string"
                ? { expiresAt: pendingRaw.expiresAt }
                : undefined;
            const status: StreamingToolCall["status"] = isError
              ? "error"
              : pendingApproval
                ? "pending_approval"
                : "success";
            setStreamingToolCalls((prev) => [
              ...prev,
              { toolUseId, name, input, status, result, durationMs, pendingApproval },
            ]);
            break;
          }
          case "error": {
            setPhase("error");
            setError(typeof e.message === "string" ? e.message : "Erro do servidor.");
            break;
          }
          case "done": {
            onDoneInternal();
            break;
          }
        }
      }

      function onDoneInternal() {
        abortRef.current = null;
        setPhase("idle");
        resetStreamingState();
        onDone();
      }
    },
    [taskId, phase, onDone, resetStreamingState],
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
    cancel,
  };
}
