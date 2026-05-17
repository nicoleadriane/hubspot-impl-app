"use client";

import { useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import type { ChatPhase } from "./use-chat";

type Props = {
  phase: ChatPhase;
  onSend: (content: string) => void;
  onCancel: () => void;
};

export function ChatInput({ phase, onSend, onCancel }: Props) {
  const [value, setValue] = useState("");
  const busy = phase === "sending" || phase === "streaming";

  const submit = () => {
    if (busy) return;
    const trimmed = value.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setValue("");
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
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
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
}
