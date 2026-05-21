"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  updateInitiativeAction,
  deleteInitiativeAction,
  type UpdateInitiativeState,
  type DeleteInitiativeState,
} from "../actions";
import type { InitiativeStatus } from "@/lib/initiatives/types";

const UPDATE_INITIAL: UpdateInitiativeState = { ok: true };
const DELETE_INITIAL: DeleteInitiativeState = { ok: true };

// Two side-by-side action groups:
//   1. Status switcher — Aberta / Concluída / Arquivada
//   2. Delete confirmation behind a two-click guard (no native confirm dialog
//      because Windows 95 modal would clash with the theme).

export function InitiativeActions({
  workspaceId,
  initiativeId,
  status,
}: {
  workspaceId: string;
  initiativeId: string;
  status: InitiativeStatus;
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

  const statuses: { value: InitiativeStatus; label: string }[] = [
    { value: "open", label: "Aberta" },
    { value: "done", label: "Concluída" },
    { value: "archived", label: "Arquivada" },
  ];

  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px]">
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

      {updateState.error && (
        <span className="text-warning basis-full">{updateState.error}</span>
      )}
      {deleteState.error && (
        <span className="text-warning basis-full">{deleteState.error}</span>
      )}
    </div>
  );
}
