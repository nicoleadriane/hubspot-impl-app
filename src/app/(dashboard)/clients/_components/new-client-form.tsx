"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { createClient, type CreateClientState } from "../actions";

const initial: CreateClientState = { ok: false };

export function NewClientForm() {
  const [state, formAction, pending] = useActionState(createClient, initial);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        type="text"
        name="name"
        placeholder="Client name"
        required
        disabled={pending}
        className="flex-1 min-w-[180px]"
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Adding…" : "+ Add client"}
      </Button>
      {state.error && (
        <span className="text-warning text-[11px] basis-full">
          {state.error}
        </span>
      )}
    </form>
  );
}
