"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { FileDropInput } from "@/components/ui/file-drop-input";
import { uploadContextAction, type UploadContextState } from "../actions";
import { ACCEPTED_MIMES } from "@/lib/workspace-files/types";

// Categoria do arquivo no nível do workspace. Per ADR 0005, workspace-level
// uploads passam a aceitar as mesmas 4 categorias semânticas das iniciativas.
// Default "context" mantém UX legada (sem clique extra pro caso comum).
const CATEGORY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "context", label: "Entradas (context)" },
  { value: "discovery", label: "Investigação (discovery)" },
  { value: "output", label: "Entregas (output)" },
  { value: "test-data", label: "Dados de teste (test-data)" },
];

const initial: UploadContextState = { ok: false };

export function UploadContextForm({ workspaceId }: { workspaceId: string }) {
  const [state, formAction, pending] = useActionState(uploadContextAction, initial);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-wrap items-start gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <select
        name="category"
        defaultValue="context"
        disabled={pending}
        className="text-[11px] border border-border-darker bg-surface px-1 py-[3px]"
        aria-label="Categoria"
      >
        {CATEGORY_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <FileDropInput
        name="file"
        accept={ACCEPTED_MIMES.join(",")}
        multiple
        required
        disabled={pending}
        className="flex-1 min-w-[260px]"
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Enviando..." : "Enviar selecionados"}
      </Button>
      {state.error && (
        <span className="text-warning text-[11px] basis-full">{state.error}</span>
      )}
    </form>
  );
}
