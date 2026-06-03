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

type TaskPortalOption = {
  id: string;
  label: string;
  typeLabel: string;
  hubId: string;
  isInitial: boolean;
};

// The model dropdown is filtered by the Initiative's provider. The user can
// either accept the Initiative's default model (empty selection) or pick a
// specific override. We never let the user pick a model from another
// provider's catalog here — that would generate a server-side mismatch.
export function NewTaskForm({
  initiativeId,
  initiativeProvider,
  initiativeDefaultModel,
  portals,
}: {
  initiativeId: string;
  initiativeProvider: string;
  initiativeDefaultModel: string | null;
  portals: TaskPortalOption[];
}) {
  const [state, formAction, pending] = useActionState(createTaskAction, INITIAL);
  const [model, setModel] = useState<string>("");

  const providerId: ProviderId = isProviderId(initiativeProvider)
    ? initiativeProvider
    : "anthropic";
  const modelsForProvider = PROVIDER_MODELS[providerId];
  const singlePortal = portals.length === 1 ? portals[0] : null;
  const defaultPortalId = portals.find((portal) => portal.isInitial)?.id ?? portals[0]?.id ?? "";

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

      {singlePortal ? (
        <div className="border border-border-dark bg-surface-raised px-2 py-1 text-[11px]">
          <input type="hidden" name="hubspotConnectionId" value={singlePortal.id} />
          <span className="font-bold">Portal da entrega:</span>{" "}
          {singlePortal.label} · {singlePortal.typeLabel} · Hub ID {singlePortal.hubId}
        </div>
      ) : portals.length > 1 ? (
        <label className="block">
          <span className="text-[11px] mb-1 block">
            Portal da entrega{" "}
            <span className="text-text-disabled">
              (todas as tools HubSpot desta conversa usam este portal)
            </span>
          </span>
          <select
            name="hubspotConnectionId"
            required
            defaultValue={defaultPortalId}
            className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
          >
            {portals.map((portal) => (
              <option key={portal.id} value={portal.id}>
                {portal.label} — {portal.typeLabel} · Hub ID {portal.hubId}
                {portal.isInitial ? " · portal inicial da iniciativa" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="border border-warning bg-surface-raised px-2 py-1 text-[11px] text-warning">
          Conecte um portal HubSpot antes de criar entregas.
        </div>
      )}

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

      <Button type="submit" disabled={pending || portals.length === 0}>
        {pending ? "Criando…" : "Criar task"}
      </Button>
    </form>
  );
}
