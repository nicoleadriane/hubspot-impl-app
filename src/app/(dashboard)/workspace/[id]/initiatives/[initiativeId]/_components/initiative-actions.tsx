"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  updateInitiativeAction,
  deleteInitiativeAction,
  type UpdateInitiativeState,
  type DeleteInitiativeState,
} from "../actions";
import type { InitiativeStatus } from "@/lib/initiatives/types";
import {
  PROVIDER_AVAILABLE,
  PROVIDER_IDS,
  PROVIDER_LABELS,
  PROVIDER_MODELS,
  isProviderId,
  type ProviderId,
} from "@/lib/claude/providers";

const UPDATE_INITIAL: UpdateInitiativeState = { ok: true };
const DELETE_INITIAL: DeleteInitiativeState = { ok: true };

// Three side-by-side action groups:
//   1. Status switcher — Aberta / Concluída / Arquivada
//   2. Provider + default-model selectors. Changing provider opens a confirm
//      modal explaining the impact on existing Tasks (per ADR 0003).
//   3. Delete confirmation behind a two-click guard (no native confirm dialog
//      because Windows 95 modal would clash with the theme).

export function InitiativeActions({
  workspaceId,
  initiativeId,
  status,
  preferredProvider,
  defaultModel,
}: {
  workspaceId: string;
  initiativeId: string;
  status: InitiativeStatus;
  preferredProvider: string;
  defaultModel: string | null;
}) {
  const [updateState, updateAction, updatePending] = useActionState(
    updateInitiativeAction,
    UPDATE_INITIAL,
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteInitiativeAction,
    DELETE_INITIAL,
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Pending-provider-change state for the alert modal.
  const [pendingProvider, setPendingProvider] = useState<ProviderId | null>(null);
  const [savingProvider, startProviderTransition] = useTransition();
  // Separate transition so the model dropdown can show its own pending state
  // without flickering when the provider modal is also in flight.
  const [savingModel, startModelTransition] = useTransition();

  // Local mirror of the provider/model selects. We keep these in component
  // state instead of submitting a form on every change because (a) the
  // provider change needs the alert modal, (b) the model change is a one-off
  // submit. This way the dropdown reflects the user's intent even before the
  // submit lands.
  const [providerLocal, setProviderLocal] = useState<ProviderId>(
    isProviderId(preferredProvider) ? preferredProvider : "anthropic",
  );
  const [modelLocal, setModelLocal] = useState<string>(defaultModel ?? "");

  const statuses: { value: InitiativeStatus; label: string }[] = [
    { value: "open", label: "Aberta" },
    { value: "done", label: "Concluída" },
    { value: "archived", label: "Arquivada" },
  ];

  const modelsForProvider = PROVIDER_MODELS[providerLocal];

  function onProviderChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value as ProviderId;
    if (next === providerLocal) return;
    setPendingProvider(next);
  }

  function cancelProviderChange() {
    setPendingProvider(null);
  }

  function confirmProviderChange() {
    if (!pendingProvider) return;
    const next = pendingProvider;
    startProviderTransition(async () => {
      const fd = new FormData();
      fd.set("workspaceId", workspaceId);
      fd.set("initiativeId", initiativeId);
      fd.set("preferred_provider", next);
      // Clear default_model when switching provider — leftover value belongs
      // to the prior provider and would fail the server-side pair check.
      fd.set("default_model", "");
      await updateAction(fd);
      setProviderLocal(next);
      setModelLocal("");
      setPendingProvider(null);
    });
  }

  function onModelChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    setModelLocal(next);
    // The action returned by useActionState must be invoked inside a
    // transition when called manually (i.e., not via <form action={...}>).
    // Without the wrap, React warns that isPending tracking is unreliable.
    startModelTransition(() => {
      const fd = new FormData();
      fd.set("workspaceId", workspaceId);
      fd.set("initiativeId", initiativeId);
      fd.set("default_model", next);
      updateAction(fd);
    });
  }

  return (
    <div className="space-y-3 text-[11px]">
      {/* ─── Status ────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <span className="text-text-disabled">Status:</span>
          {statuses.map((s) => (
            <form key={s.value} action={updateAction} className="inline">
              <input type="hidden" name="workspaceId" value={workspaceId} />
              <input type="hidden" name="initiativeId" value={initiativeId} />
              <input type="hidden" name="status" value={s.value} />
              <button
                type="submit"
                disabled={updatePending || status === s.value}
                className={`px-2 py-0.5 border ${
                  status === s.value
                    ? "bg-accent text-accent-text border-border-darker font-bold"
                    : "bg-surface-raised border-border-darker hover:bg-surface"
                } disabled:cursor-default`}
              >
                {s.label}
              </button>
            </form>
          ))}
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {confirmDelete ? (
            <form action={deleteAction} className="flex items-center gap-2">
              <input type="hidden" name="workspaceId" value={workspaceId} />
              <input type="hidden" name="initiativeId" value={initiativeId} />
              <span className="text-warning">
                Apagar iniciativa, suas tasks e arquivos?
              </span>
              <Button type="submit" disabled={deletePending}>
                {deletePending ? "Apagando…" : "Sim, apagar"}
              </Button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-text-disabled underline"
              >
                cancelar
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="text-warning underline"
            >
              apagar iniciativa
            </button>
          )}
        </div>
      </div>

      {/* ─── Provider + default model ──────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-t-border-dark">
        <div className="flex items-center gap-1">
          <span className="text-text-disabled">Provider:</span>
          <select
            value={providerLocal}
            onChange={onProviderChange}
            disabled={savingProvider || updatePending}
            className="px-2 py-0.5 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
          >
            {PROVIDER_IDS.map((id) => (
              <option key={id} value={id} disabled={!PROVIDER_AVAILABLE[id]}>
                {PROVIDER_LABELS[id]}
                {!PROVIDER_AVAILABLE[id] ? " (em breve)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1">
          <span className="text-text-disabled">Modelo padrão:</span>
          <select
            value={modelLocal}
            onChange={onModelChange}
            disabled={savingModel || savingProvider}
            className="px-2 py-0.5 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
          >
            <option value="">Default do provider</option>
            {modelsForProvider.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <span className="text-text-disabled">
          (tasks novas herdam; cada task pode mudar o modelo)
        </span>
      </div>

      {/* ─── Provider-change alert modal ───────────────────────────────── */}
      {pendingProvider && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50"
          onClick={cancelProviderChange}
        >
          <div
            className="bg-surface border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark p-4 max-w-md text-[12px] space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="font-bold">
              ⚠️ Mudar provider de{" "}
              <code>{PROVIDER_LABELS[providerLocal]}</code> para{" "}
              <code>{PROVIDER_LABELS[pendingProvider]}</code>
            </p>
            <ul className="list-disc list-inside space-y-1 text-text-secondary">
              <li>
                Tasks com modelo override <code>(preferred_model ≠ null)</code>{" "}
                terão o override ignorado e cairão no default do novo provider
                no próximo turn.
              </li>
              <li>Histórico de conversas é preservado intacto.</li>
              <li>
                Capabilities perdidas no Ollama: web_search, leitura nativa de
                PDFs (degrade pra text extraction).
              </li>
              <li>
                Tool calling pode ficar menos confiável; observe se o write
                approval gate começa a falhar mais.
              </li>
            </ul>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={cancelProviderChange}
                disabled={savingProvider}
                className="px-3 py-1 border border-border-darker bg-surface-raised hover:bg-surface"
              >
                Cancelar
              </button>
              <Button onClick={confirmProviderChange} disabled={savingProvider}>
                {savingProvider ? "Salvando…" : "Mudar mesmo assim"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {updateState.error && (
        <span className="text-warning block">{updateState.error}</span>
      )}
      {deleteState.error && (
        <span className="text-warning block">{deleteState.error}</span>
      )}
    </div>
  );
}
