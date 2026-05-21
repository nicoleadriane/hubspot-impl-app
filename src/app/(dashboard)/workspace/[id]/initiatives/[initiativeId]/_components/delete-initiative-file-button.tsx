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
}: {
  workspaceId: string;
  initiativeId: string;
  fileId: string;
}) {
  const [state, formAction, pending] = useActionState(deleteInitiativeFileAction, INITIAL);

  return (
    <form action={formAction} className="inline">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="initiativeId" value={initiativeId} />
      <input type="hidden" name="fileId" value={fileId} />
      <button
        type="submit"
        disabled={pending}
        className="text-[11px] text-warning underline disabled:opacity-50"
        title={state.error ?? undefined}
      >
        {pending ? "…" : "remover"}
      </button>
    </form>
  );
}
