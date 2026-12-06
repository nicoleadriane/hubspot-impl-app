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
        className="inline-flex h-8 items-center rounded-lg px-2.5 text-[13px] font-medium text-danger hover:bg-danger-soft disabled:opacity-50"
        title={state.error ?? "Remover arquivo"}
      >
        {pending ? "…" : "remover"}
      </button>
    </form>
  );
}
