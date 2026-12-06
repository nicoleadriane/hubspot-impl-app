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
      <div className="rounded-full bg-warning-soft px-3 py-1 text-[13px] text-warning">
        Aplicando em: nenhum portal ativo. Conecte um portal antes de usar tools HubSpot.
      </div>
    );
  }

  if (portals.length === 1 && current) {
    return (
      <div className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-border bg-surface-raised/60 py-0.5 pl-3 pr-1 text-[13px] pr-3">
        <span className="text-text-muted">Aplicando em:</span>{" "}
        <strong>{current.typeLabel}</strong> · {current.label} · Hub ID {current.hubId}
      </div>
    );
  }

  return (
    <label className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-warning/40 bg-warning-soft py-0.5 pl-3 pr-1 text-[13px]">
      <span className="text-warning font-semibold">Aplicando em</span>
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
        className="h-7 max-w-[360px] rounded-full border-0 bg-transparent py-0 pl-1 pr-7 font-medium"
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
      <span className="text-xs text-text-muted">
        {pending ? "salvando..." : "writes exigem aprovação neste portal"}
      </span>
      {error && <span className="basis-full pl-1 text-xs text-danger">{error}</span>}
    </label>
  );
}
