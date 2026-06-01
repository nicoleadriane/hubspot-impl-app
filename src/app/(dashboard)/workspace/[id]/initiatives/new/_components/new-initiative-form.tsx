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

export type InitiativePortalOption = {
  id: string;
  label: string;
  typeLabel: string;
  isDefault: boolean;
};

export function NewInitiativeForm({
  workspaceId,
  portals,
}: {
  workspaceId: string;
  portals: InitiativePortalOption[];
}) {
  const [state, formAction, pending] = useActionState(createInitiativeAction, INITIAL);
  const [provider, setProvider] = useState<ProviderId>(DEFAULT_PROVIDER);
  // Empty string = "use o default do provider" (column stays NULL).
  const [defaultModel, setDefaultModel] = useState("");

  const modelsForProvider = PROVIDER_MODELS[provider];
  const singlePortal = portals.length === 1 ? portals[0] : null;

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

      {singlePortal ? (
        <div className="border border-border-dark bg-surface-raised p-2 text-[11px]">
          <input type="hidden" name="hubspotConnectionId" value={singlePortal.id} />
          <span className="font-bold">Portal inicial:</span>{" "}
          <span>{singlePortal.label}</span>{" "}
          <span className="text-text-disabled">({singlePortal.typeLabel})</span>
        </div>
      ) : (
        <label className="block">
          <span className="text-[11px] mb-1 block">Portal inicial</span>
          <select
            name="hubspotConnectionId"
            required
            defaultValue={portals.find((portal) => portal.isDefault)?.id ?? portals[0]?.id}
            className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
          >
            {portals.map((portal) => (
              <option key={portal.id} value={portal.id}>
                {portal.label} — {portal.typeLabel}
                {portal.isDefault ? " · padrão" : ""}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[10px] text-text-disabled">
            A iniciativa pertence ao cliente; este portal é só o ambiente inicial de trabalho.
          </span>
        </label>
      )}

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
