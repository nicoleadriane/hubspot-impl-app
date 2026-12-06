"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { FileDropInput } from "@/components/ui/file-drop-input";
import {
  uploadInitiativeFileAction,
  type UploadInitiativeFileState,
} from "../actions";
import {
  ACCEPTED_MIMES,
  type FileCategory,
} from "@/lib/workspace-files/types";

const INITIAL: UploadInitiativeFileState = { ok: false };

export function UploadInitiativeFileForm({
  workspaceId,
  initiativeId,
  category,
}: {
  workspaceId: string;
  initiativeId: string;
  category: FileCategory;
}) {
  const [state, formAction, pending] = useActionState(uploadInitiativeFileAction, INITIAL);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-wrap items-start gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="initiativeId" value={initiativeId} />
      <input type="hidden" name="category" value={category} />
      <FileDropInput
        name="file"
        accept={ACCEPTED_MIMES.join(",")}
        multiple
        required
        disabled={pending}
        className="flex-1 min-w-[260px]"
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Enviando..." : "Enviar selecionados"}
      </Button>
      {state.error && (
        <span className="text-warning text-[13px] basis-full">{state.error}</span>
      )}
    </form>
  );
}
