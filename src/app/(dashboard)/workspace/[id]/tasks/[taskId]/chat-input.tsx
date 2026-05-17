"use client";

import { forwardRef, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import type { ChatPhase } from "./use-chat";

type Props = {
  value: string;
  onChange: (next: string) => void;
  phase: ChatPhase;
  onSubmit: () => void;
  onCancel: () => void;
  onOpenTemplates: () => void;
};

// Controlled textarea — the parent owns `value` so the templates drawer can
// drop rendered text in via the same setter. Enter submits, Shift+Enter
// inserts a newline. Forward the ref so the parent can focus / set caret
// position after template insertion.
export const ChatInput = forwardRef<HTMLTextAreaElement, Props>(function ChatInput(
  { value, onChange, phase, onSubmit, onCancel, onOpenTemplates },
  ref,
) {
  const busy = phase === "sending" || phase === "streaming";

  const submit = () => {
    if (busy) return;
    if (!value.trim()) return;
    onSubmit();
  };

  const handleKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="border-t border-t-border-darker bg-surface px-3 py-2">
      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={onOpenTemplates}
          disabled={busy}
          title="Inserir um template no chat"
          className="px-2 py-1 bg-surface-raised text-text-primary border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark active:border-t-border-dark active:border-l-border-dark active:border-r-border-light active:border-b-border-light disabled:text-text-disabled disabled:cursor-not-allowed"
        >
          📋
        </button>
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKey}
          rows={2}
          placeholder={busy ? "Claude está pensando…" : "Digite sua mensagem (Enter envia, Shift+Enter quebra linha)"}
          disabled={busy}
          className="flex-1 px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker resize-none disabled:bg-surface disabled:text-text-disabled"
        />
        {busy ? (
          <Button type="button" onClick={onCancel}>
            Cancelar
          </Button>
        ) : (
          <Button type="button" onClick={submit} disabled={!value.trim()}>
            Enviar
          </Button>
        )}
      </div>
      {phase === "streaming" && (
        <p className="text-[10px] text-text-disabled mt-1">
          Conexão pode ser cancelada — o servidor termina o trabalho mesmo assim.
        </p>
      )}
    </div>
  );
});
