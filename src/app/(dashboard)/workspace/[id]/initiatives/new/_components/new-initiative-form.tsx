"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import {
  createInitiativeAction,
  type CreateInitiativeState,
} from "../../[initiativeId]/actions";

const INITIAL: CreateInitiativeState = { ok: true };

export function NewInitiativeForm({ workspaceId }: { workspaceId: string }) {
  const [state, formAction, pending] = useActionState(createInitiativeAction, INITIAL);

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
