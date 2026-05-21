"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { createTaskAction, type CreateTaskState } from "../actions";
import {
  PROVIDER_LABELS,
  PROVIDER_MODELS,
  isProviderId,
  type ProviderId,
} from "@/lib/claude/providers";

const INITIAL: CreateTaskState = { ok: true };

// The model dropdown is filtered by the Initiative's provider. The user can
// either accept the Initiative's default model (empty selection) or pick a
// specific override. We never let the user pick a model from another
// provider's catalog here — that would generate a server-side mismatch.
export function NewTaskForm({
  initiativeId,
  initiativeProvider,
  initiativeDefaultModel,
}: {
  initiativeId: string;
  initiativeProvider: string;
  initiativeDefaultModel: string | null;
}) {
  const [state, formAction, pending] = useActionState(createTaskAction, INITIAL);
  const [model, setModel] = useState<string>("");

  const providerId: ProviderId = isProviderId(initiativeProvider)
    ? initiativeProvider
    : "anthropic";
  const modelsForProvider = PROVIDER_MODELS[providerId];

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

      <label className="block">
        <span className="text-[11px] mb-1 block">
          Modelo{" "}
          <span className="text-text-disabled">
            ({PROVIDER_LABELS[providerId]} · padrão da iniciativa:{" "}
            {initiativeDefaultModel ?? "default do provider"})
          </span>
        </span>
        <select
          name="preferred_model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
        >
          <option value="">Herdar da iniciativa</option>
          {modelsForProvider.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label} — {m.description}
            </option>
          ))}
        </select>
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
