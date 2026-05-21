"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  uploadInitiativeFileAction,
  type UploadInitiativeFileState,
} from "../actions";
import {
  ACCEPTED_MIMES,
  type InitiativeFileCategory,
} from "@/lib/initiative-files/types";

const INITIAL: UploadInitiativeFileState = { ok: false };

export function UploadInitiativeFileForm({
  workspaceId,
  initiativeId,
  category,
}: {
  workspaceId: string;
  initiativeId: string;
  category: InitiativeFileCategory;
}) {
  const [state, formAction, pending] = useActionState(uploadInitiativeFileAction, INITIAL);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="initiativeId" value={initiativeId} />
      <input type="hidden" name="category" value={category} />
      <input
        type="file"
        name="file"
        accept={ACCEPTED_MIMES.join(",")}
        multiple
        required
        disabled={pending}
        className="flex-1 min-w-[200px] text-[11px]"
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Enviando…" : "+ Adicionar"}
      </Button>
      {state.error && (
        <span className="text-warning text-[11px] basis-full">{state.error}</span>
      )}
    </form>
  );
}
