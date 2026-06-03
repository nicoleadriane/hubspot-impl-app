"use client";

import { useRouter } from "next/navigation";
import { useTransition, useState } from "react";
import { publishActiveWorkspacePortal } from "../../../_components/workspace-portal-strip";
import { updateTaskHubspotPortalAction } from "../actions";

export type TaskPortalSelectorOption = {
  id: string;
  label: string;
  typeLabel: string;
  hubId: string;
};

export function TaskPortalSelector({
  workspaceId,
  taskId,
  currentHubspotConnectionId,
  portals,
}: {
  workspaceId: string;
  taskId: string;
  currentHubspotConnectionId: string | null;
  portals: TaskPortalSelectorOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(currentHubspotConnectionId ?? "");
  const current = portals.find((portal) => portal.id === selectedId) ?? null;

  if (portals.length === 0) {
    return (
      <div className="border border-warning bg-surface-raised px-2 py-1 text-warning">
        Aplicando em: nenhum portal ativo. Conecte um portal antes de usar tools HubSpot.
      </div>
    );
  }

  if (portals.length === 1 && current) {
    return (
      <div className="border border-border-dark bg-surface-raised px-2 py-1">
        <span className="text-text-disabled">Aplicando em:</span>{" "}
        <strong>{current.typeLabel}</strong> · {current.label} · Hub ID {current.hubId}
      </div>
    );
  }

  return (
    <label className="inline-flex max-w-full flex-wrap items-center gap-1 border border-warning bg-surface-raised px-2 py-1">
      <span className="text-warning font-bold">Aplicando em</span>
      <select
        value={selectedId}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value;
          const previous = selectedId;
          const nextPortal = portals.find((portal) => portal.id === next) ?? null;
          const previousPortal = portals.find((portal) => portal.id === previous) ?? null;
          setSelectedId(next);
          publishActiveWorkspacePortal(nextPortal);
          setError(null);
          startTransition(async () => {
            const result = await updateTaskHubspotPortalAction({
              workspaceId,
              taskId,
              hubspotConnectionId: next,
            });
            if (!result.ok) {
              setSelectedId(previous);
              publishActiveWorkspacePortal(previousPortal);
              setError(result.error ?? "Falha ao trocar portal.");
              return;
            }
            router.refresh();
          });
        }}
        className="max-w-[360px] bg-bg px-1 py-0.5 border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
      >
        <option value="" disabled>
          Escolha o portal
        </option>
        {portals.map((portal) => (
          <option key={portal.id} value={portal.id}>
            {portal.typeLabel} — {portal.label} · Hub ID {portal.hubId}
          </option>
        ))}
      </select>
      <span className="text-[10px] text-text-disabled">
        {pending ? "salvando..." : "writes exigem aprovação neste portal"}
      </span>
      {error && <span className="basis-full text-[10px] text-warning">{error}</span>}
    </label>
  );
}
