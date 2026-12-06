"use client";

import Image from "next/image";
import { forwardRef, type ChangeEvent, type KeyboardEvent, useRef } from "react";
import { LayoutTemplate, Paperclip, SendHorizontal, X } from "lucide-react";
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
    <div className="border-t border-border bg-surface px-4 pb-4 pt-3">
      <div className="rounded-xl border border-border-strong bg-surface p-2.5 focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent/20 transition-shadow">
        {images.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {images.map((image, index) => (
              <div
                key={`${image.name}-${index}`}
                className="flex items-center gap-2 rounded-lg border border-border bg-surface-raised px-2 py-1 text-[13px]"
              >
                <Image
                  src={`data:${image.mediaType};base64,${image.data}`}
                  alt=""
                  width={32}
                  height={32}
                  unoptimized
                  className="h-8 w-8 rounded object-cover"
                />
                <span className="max-w-[180px] truncate" title={image.name}>
                  {image.name}
                </span>
                <span className="text-xs text-text-muted">{formatBytes(image.sizeBytes)}</span>
                <button
                  type="button"
                  onClick={() => onRemoveImage(index)}
                  disabled={busy}
                  aria-label={`Remover ${image.name}`}
                  className="rounded p-0.5 text-text-muted hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                >
                  <X size={14} aria-hidden />
                </button>
              </div>
            ))}
          </div>
        )}
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKey}
          rows={2}
          aria-label="Mensagem para o Claude"
          placeholder={busy ? "Claude está pensando…" : "Peça algo ao Claude…  (Enter envia, Shift+Enter quebra linha)"}
          disabled={busy}
          className="block w-full resize-none border-0 bg-transparent px-1.5 py-1 shadow-none focus:shadow-none disabled:text-text-muted"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={handleFiles}
        />
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onOpenTemplates}
              disabled={busy}
              title="Inserir um template no chat"
            >
              <LayoutTemplate size={15} aria-hidden />
              Templates
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
              title="Anexar imagem ao chat"
              aria-label="Anexar imagem"
            >
              <Paperclip size={15} aria-hidden />
            </Button>
          </div>
          {busy ? (
            <Button type="button" size="sm" onClick={onCancel}>
              Cancelar
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={submit}
              disabled={!value.trim() && images.length === 0}
            >
              <SendHorizontal size={15} aria-hidden />
              Enviar
            </Button>
          )}
        </div>
      </div>
      {imageError && <p className="mt-2 text-[13px] text-danger">{imageError}</p>}
      {phase === "streaming" && (
        <p className="mt-2 text-xs text-text-muted">
          Pode cancelar a conexão: o servidor termina o trabalho mesmo assim.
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
