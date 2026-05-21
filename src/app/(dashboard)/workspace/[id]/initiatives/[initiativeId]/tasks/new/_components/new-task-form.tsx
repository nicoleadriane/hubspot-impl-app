"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { createTaskAction, type CreateTaskState } from "../actions";

const INITIAL: CreateTaskState = { ok: true };

export function NewTaskForm({ initiativeId }: { initiativeId: string }) {
  const [state, formAction, pending] = useActionState(createTaskAction, INITIAL);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="initiativeId" value={initiativeId} />

      <label className="block">
        <span className="text-[11px] mb-1 block">
          Título <span className="text-text-disabled">(opcional — gerado do escopo se vazio)</span>
        </span>
        <input
          name="title"
          maxLength={100}
          placeholder="ex: Listar pipelines de Deal · Mapear workflows que tocam TPV"
          className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
          autoFocus
        />
      </label>

      <label className="block">
        <span className="text-[11px] mb-1 block">Escopo</span>
        <textarea
          name="description"
          rows={6}
          placeholder="Detalhes do que precisa ser feito, restrições, dados de origem..."
          className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker resize-y"
        />
      </label>

      {!state.ok && state.error && (
        <div className="p-2 border border-warning text-warning bg-surface-raised text-[11px]">
          {state.error}
        </div>
      )}

      <Button type="submit" disabled={pending}>
        {pending ? "Criando…" : "Criar task"}
      </Button>
    </form>
  );
}
