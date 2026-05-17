"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { uploadContextAction, type UploadContextState } from "../actions";
import { ACCEPTED_MIMES } from "@/lib/workspace-context/types";

const initial: UploadContextState = { ok: false };

export function UploadContextForm({ workspaceId }: { workspaceId: string }) {
  const [state, formAction, pending] = useActionState(uploadContextAction, initial);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input
        type="file"
        name="file"
        accept={ACCEPTED_MIMES.join(",")}
        multiple
        required
        disabled={pending}
        className="flex-1 min-w-[200px]"
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Enviando…" : "+ Adicionar arquivo(s)"}
      </Button>
      {state.error && (
        <span className="text-warning text-[11px] basis-full">{state.error}</span>
      )}
    </form>
  );
}
