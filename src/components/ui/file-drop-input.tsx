"use client";

import { useEffect, useId, useRef, useState } from "react";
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
    ? "bg-accent text-accent-text border-border-darker"
    : "bg-bg text-text-primary border-border-dark";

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
      <div className="flex items-stretch gap-2">
        <div
          aria-live="polite"
          className={[
            "flex min-h-8 flex-1 items-center border px-2 py-1 text-[11px]",
            "border-t-border-darker border-l-border-darker border-r-border-light border-b-border-light",
            disabled ? "text-text-disabled opacity-70" : "bg-bg text-text-primary",
          ].join(" ")}
        >
          {summary}
        </div>
        <Button type="button" disabled={disabled} onClick={openFileDialog}>
          + Selecionar arquivo(s)
        </Button>
      </div>
      <div
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={[
          "mt-2 flex min-h-[58px] items-center justify-between gap-3 border px-3 py-2 text-[11px]",
          "border-t-border-darker border-l-border-darker border-r-border-light border-b-border-light",
          disabled ? "text-text-disabled opacity-70" : tone,
        ].join(" ")}
      >
        <span>{dragActive ? "Solte para anexar" : "Solte os arquivos aqui"}</span>
        <span className="font-mono text-[10px] text-current">{summary}</span>
      </div>
      {selectedFiles.length > 0 && (
        <div className="mt-2 border border-border-darker text-[11px]">
          <div className="grid grid-cols-[1fr_110px] border-b border-border-dark bg-surface px-2 py-1 font-bold">
            <span>Arquivo selecionado</span>
            <span>Tamanho</span>
          </div>
          {selectedFiles.map((file) => (
            <div
              key={`${file.name}-${file.size}-${file.lastModified}`}
              className="grid grid-cols-[1fr_110px] border-b border-border-dark px-2 py-1 last:border-b-0"
            >
              <span className="truncate" title={file.name}>
                {file.name}
              </span>
              <span className="font-mono">{formatBytes(file.size)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
