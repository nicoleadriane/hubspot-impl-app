"use client";

import Image from "next/image";
import { forwardRef, type ChangeEvent, type KeyboardEvent, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { ChatImageAttachment } from "@/lib/claude/image-attachments";
import type { ChatPhase } from "./use-chat";

type Props = {
  value: string;
  onChange: (next: string) => void;
  images: ChatImageAttachment[];
  phase: ChatPhase;
  onSubmit: () => void;
  onCancel: () => void;
  onOpenTemplates: () => void;
  onAddImages: (files: FileList) => void;
  onRemoveImage: (index: number) => void;
  imageError?: string | null;
};

// Controlled textarea — the parent owns `value` so the templates drawer can
// drop rendered text in via the same setter. Enter submits, Shift+Enter
// inserts a newline. Forward the ref so the parent can focus / set caret
// position after template insertion.
export const ChatInput = forwardRef<HTMLTextAreaElement, Props>(function ChatInput(
  {
    value,
    onChange,
    images,
    phase,
    onSubmit,
    onCancel,
    onOpenTemplates,
    onAddImages,
    onRemoveImage,
    imageError,
  },
  ref,
) {
  const busy = phase === "sending" || phase === "streaming";
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const submit = () => {
    if (busy) return;
    if (!value.trim() && images.length === 0) return;
    onSubmit();
  };

  const handleKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      onAddImages(event.target.files);
    }
    event.target.value = "";
  };

  return (
    <div className="border-t border-t-border-darker bg-surface px-3 py-2">
      {images.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {images.map((image, index) => (
            <div
              key={`${image.name}-${index}`}
              className="flex items-center gap-2 bg-bg border border-border-dark px-2 py-1 text-[11px]"
            >
              <Image
                src={`data:${image.mediaType};base64,${image.data}`}
                alt=""
                width={32}
                height={32}
                unoptimized
                className="h-8 w-8 object-cover border border-border-dark bg-surface"
              />
              <span className="max-w-[180px] truncate" title={image.name}>
                {image.name}
              </span>
              <span className="font-mono text-text-disabled">
                {formatBytes(image.sizeBytes)}
              </span>
              <button
                type="button"
                onClick={() => onRemoveImage(index)}
                disabled={busy}
                className="text-warning underline disabled:text-text-disabled"
              >
                remover
              </button>
            </div>
          ))}
        </div>
      )}
      {imageError && (
        <div className="mb-2 text-[11px] text-warning">{imageError}</div>
      )}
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
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={handleFiles}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
          title="Anexar imagem ao chat"
          className="px-2 py-1 bg-surface-raised text-text-primary border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark active:border-t-border-dark active:border-l-border-dark active:border-r-border-light active:border-b-border-light disabled:text-text-disabled disabled:cursor-not-allowed"
        >
          🖼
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
          <Button type="button" onClick={submit} disabled={!value.trim() && images.length === 0}>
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

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
