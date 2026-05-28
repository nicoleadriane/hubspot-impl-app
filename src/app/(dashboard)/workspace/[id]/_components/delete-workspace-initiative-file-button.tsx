"use client";

import { useActionState } from "react";
import {
  deleteWorkspaceInitiativeFileAction,
  type DeleteWorkspaceInitiativeFileState,
} from "../actions";

const initial: DeleteWorkspaceInitiativeFileState = { ok: false };

export function DeleteWorkspaceInitiativeFileButton({
  workspaceId,
  fileId,
}: {
  workspaceId: string;
  fileId: string;
}) {
  const [state, formAction, pending] = useActionState(
    deleteWorkspaceInitiativeFileAction,
    initial,
  );

  return (
    <form
      action={formAction}
      className="inline"
      onSubmit={(event) => {
        if (!confirm("Remover este arquivo?")) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="fileId" value={fileId} />
      <button
        type="submit"
        disabled={pending}
        className="border border-border-darker bg-surface-raised px-2 py-0.5 text-[11px] text-warning underline hover:bg-bg disabled:opacity-50"
        title={state.error ?? "Remover arquivo"}
      >
        {pending ? "…" : "remover"}
      </button>
    </form>
  );
}
