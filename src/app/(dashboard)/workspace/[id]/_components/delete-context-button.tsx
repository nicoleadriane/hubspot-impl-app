"use client";

import { useActionState } from "react";
import { deleteContextAction, type DeleteContextState } from "../actions";

const initial: DeleteContextState = { ok: false };

export function DeleteContextButton({
  workspaceId,
  contextFileId,
}: {
  workspaceId: string;
  contextFileId: string;
}) {
  const [state, formAction, pending] = useActionState(deleteContextAction, initial);

  return (
    <form action={formAction} className="inline">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="contextFileId" value={contextFileId} />
      <button
        type="submit"
        disabled={pending}
        className="text-text-disabled hover:text-warning underline disabled:no-underline"
        title={state.error ?? "Remover"}
      >
        {pending ? "Removendo…" : "remover"}
      </button>
    </form>
  );
}
