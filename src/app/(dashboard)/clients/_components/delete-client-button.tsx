"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteClientAction } from "../actions";

// Two-tap delete: confirm() dialog → server action. The cascade kills the
// workspace + every downstream row, so the confirmation enumerates what is
// lost to avoid accidental clicks.
export function DeleteClientButton({
  clientId,
  clientName,
}: {
  clientId: string;
  clientName: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleClick = () => {
    const confirmed = window.confirm(
      `Deletar cliente "${clientName}"?\n\nIsso também remove o workspace, todas as tasks, mensagens, arquivos de contexto, a conexão HubSpot, o histórico de tools (audit log) e métricas de uso deste cliente. A ação é irreversível.`,
    );
    if (!confirmed) return;

    setError(null);
    startTransition(async () => {
      const result = await deleteClientAction({ clientId });
      if (!result.ok) {
        setError(result.error ?? "Falha desconhecida.");
        return;
      }
      router.refresh();
    });
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        className="text-warning underline disabled:text-text-disabled"
        title="Remove o cliente e tudo abaixo (workspace, tasks, mensagens, conexão HubSpot)."
      >
        {pending ? "Deletando…" : "Deletar"}
      </button>
      {error && <span className="text-warning text-[10px]">({error})</span>}
    </span>
  );
}
