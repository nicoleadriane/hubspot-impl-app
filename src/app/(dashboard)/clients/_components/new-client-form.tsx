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
        placeholder="Nome do cliente"
        required
        disabled={pending}
        aria-label="Nome do cliente"
        className="h-9 flex-1 min-w-[220px]"
      />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Adicionando…" : "Adicionar cliente"}
      </Button>
      {state.error && (
        <span className="text-danger text-[13px] basis-full">
          {state.error}
        </span>
      )}
    </form>
  );
}
