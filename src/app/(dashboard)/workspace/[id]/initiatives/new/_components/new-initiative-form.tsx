"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  createInitiativeAction,
  type CreateInitiativeState,
} from "../../[initiativeId]/actions";
import {
  PROVIDER_AVAILABLE,
  PROVIDER_IDS,
  PROVIDER_LABELS,
  PROVIDER_MODELS,
  type ProviderId,
} from "@/lib/claude/providers";

const INITIAL: CreateInitiativeState = { ok: true };

const DEFAULT_PROVIDER: ProviderId = "anthropic";

export function NewInitiativeForm({ workspaceId }: { workspaceId: string }) {
  const [state, formAction, pending] = useActionState(createInitiativeAction, INITIAL);
  const [provider, setProvider] = useState<ProviderId>(DEFAULT_PROVIDER);
  // Empty string = "use o default do provider" (column stays NULL).
  const [defaultModel, setDefaultModel] = useState("");

  const modelsForProvider = PROVIDER_MODELS[provider];

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />

      <label className="block">
        <span className="text-[11px] mb-1 block">Nome</span>
        <input
          name="name"
          maxLength={120}
          required
          placeholder="ex: Reavaliação de Proposta · Reunião semanal 13/05 · Upload de leads"
          className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
          autoFocus
        />
      </label>

      <label className="block">
        <span className="text-[11px] mb-1 block">
          Descrição <span className="text-text-disabled">(opcional)</span>
        </span>
        <textarea
          name="description"
          rows={4}
          placeholder="Contexto, escopo, restrições, link pra material original..."
          className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker resize-y"
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-[11px] mb-1 block">Provider de IA</span>
          <select
            name="preferred_provider"
            value={provider}
            onChange={(e) => {
              const next = e.target.value as ProviderId;
              setProvider(next);
              setDefaultModel(""); // reset model when provider changes
            }}
            className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
          >
            {PROVIDER_IDS.map((id) => (
              <option key={id} value={id} disabled={!PROVIDER_AVAILABLE[id]}>
                {PROVIDER_LABELS[id]}
                {!PROVIDER_AVAILABLE[id] ? " (em breve)" : ""}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] mb-1 block">
            Modelo padrão <span className="text-text-disabled">(pra novas tasks)</span>
          </span>
          <select
            name="default_model"
            value={defaultModel}
            onChange={(e) => setDefaultModel(e.target.value)}
            className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
          >
            <option value="">Default do provider</option>
            {modelsForProvider.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.description}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!state.ok && state.error && (
        <div className="p-2 border border-warning text-warning bg-surface-raised text-[11px]">
          {state.error}
        </div>
      )}

      <Button type="submit" disabled={pending}>
        {pending ? "Criando…" : "Criar iniciativa"}
      </Button>
    </form>
  );
}
