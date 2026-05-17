"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

// Banner shown when the last persisted message is an assistant turn that
// emitted a local `tool_use` block without a matching `tool_result` follow-up.
// That can happen either because (a) the server-side loop is still running
// for this task (user closed the tab mid-stream, server kept going per D3),
// or (b) the loop crashed. v1 has no SSE resume — manual refresh is the
// official recovery path (plan D11f).
export function IncompleteTurnBanner() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2 bg-surface-raised border-2 border-t-warning border-l-warning border-r-warning border-b-warning text-[11px]">
      <span>
        ⏳ Claude pode estar processando ainda. Atualize em alguns segundos para ver o resultado.
      </span>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
        className="px-2 py-0.5 bg-surface text-text-primary border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark active:border-t-border-dark active:border-l-border-dark active:border-r-border-light active:border-b-border-light disabled:text-text-disabled"
      >
        {pending ? "Atualizando…" : "Atualizar"}
      </button>
    </div>
  );
}
