"use client";

import { useActionState } from "react";
import {
  deleteInitiativeFileAction,
  type DeleteInitiativeFileState,
} from "../actions";

const INITIAL: DeleteInitiativeFileState = { ok: false };

export function DeleteInitiativeFileButton({
  workspaceId,
  initiativeId,
  fileId,
  label = "remover",
}: {
  workspaceId: string;
  initiativeId: string;
  fileId: string;
  label?: string;
}) {
  const [state, formAction, pending] = useActionState(deleteInitiativeFileAction, INITIAL);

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
      <input type="hidden" name="initiativeId" value={initiativeId} />
      <input type="hidden" name="fileId" value={fileId} />
      <button
        type="submit"
        disabled={pending}
        className="border border-border-darker bg-surface-raised px-2 py-0.5 text-[11px] text-warning underline hover:bg-bg disabled:opacity-50"
        title={state.error ?? undefined}
      >
        {pending ? "…" : label}
      </button>
    </form>
  );
}
