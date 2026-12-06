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
    <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-[13px]">
      <span>
        Claude pode ainda estar processando. Atualize em alguns segundos para ver o resultado.
      </span>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
        className="h-8 rounded-lg border border-border-strong bg-surface px-3 font-medium hover:bg-surface-raised disabled:opacity-50"
      >
        {pending ? "Atualizando…" : "Atualizar"}
      </button>
    </div>
  );
}
