"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";

type FileDropInputProps = {
  name: string;
  accept: string;
  multiple?: boolean;
  required?: boolean;
  disabled?: boolean;
  className?: string;
};

export function FileDropInput({
  name,
  accept,
  multiple = false,
  required = false,
  disabled = false,
  className = "",
}: FileDropInputProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;

    function onReset() {
      setSelectedFiles([]);
      setDragActive(false);
    }

    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  function syncFileCount() {
    setSelectedFiles(Array.from(inputRef.current?.files ?? []));
  }

  function openFileDialog() {
    if (!disabled) inputRef.current?.click();
  }

  function onDragOver(e: React.DragEvent<HTMLDivElement>) {
    if (disabled) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDragActive(true);
  }

  function onDragLeave(e: React.DragEvent<HTMLDivElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragActive(false);
    }
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    if (disabled) return;
    e.preventDefault();
    setDragActive(false);

    const input = inputRef.current;
    if (!input) return;
    input.files = e.dataTransfer.files;
    syncFileCount();
  }

  const selectedCount = selectedFiles.length;
  const summary =
    selectedCount > 0
      ? `${selectedCount} arquivo${selectedCount === 1 ? "" : "s"} selecionado${
          selectedCount === 1 ? "" : "s"
        }`
      : "Nenhum arquivo selecionado";
  const tone = dragActive
    ? "border-accent bg-accent-soft text-accent-soft-text"
    : "border-border-strong bg-surface-raised/40 text-text-muted";

  return (
    <div className={["min-w-[280px]", className].filter(Boolean).join(" ")}>
      <input
        ref={inputRef}
        id={id}
        type="file"
        name={name}
        accept={accept}
        multiple={multiple}
        required={required}
        disabled={disabled}
        onChange={syncFileCount}
        className="sr-only"
      />
      <div
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={[
          "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-[13px] transition-colors",
          disabled ? "opacity-60" : tone,
        ].join(" ")}
      >
        <span className="flex items-center gap-2.5">
          <Upload size={18} aria-hidden className="shrink-0" />
          <span>
            {dragActive ? "Solte para anexar" : "Arraste arquivos aqui"}
            <span aria-live="polite" className="block text-xs text-text-muted">
              {summary}
            </span>
          </span>
        </span>
        <Button type="button" size="sm" disabled={disabled} onClick={openFileDialog}>
          Selecionar arquivos
        </Button>
      </div>
      {selectedFiles.length > 0 && (
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border text-[13px]">
          {selectedFiles.map((file) => (
            <li
              key={`${file.name}-${file.size}-${file.lastModified}`}
              className="flex items-center justify-between gap-3 px-3 py-1.5"
            >
              <span className="truncate" title={file.name}>
                {file.name}
              </span>
              <span className="shrink-0 text-xs text-text-muted">{formatBytes(file.size)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
