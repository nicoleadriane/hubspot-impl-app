"use client";

import { useEffect, useState } from "react";

export type WorkspacePortalStripPortal = {
  label: string;
  typeLabel: string;
  hubId: string;
};

const ACTIVE_PORTAL_EVENT = "hubspot-impl:active-portal";

export function publishActiveWorkspacePortal(portal: WorkspacePortalStripPortal | null) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ACTIVE_PORTAL_EVENT, { detail: portal }));
}

export function ActiveWorkspacePortalSync({
  portal,
}: {
  portal: WorkspacePortalStripPortal | null;
}) {
  useEffect(() => {
    publishActiveWorkspacePortal(portal);
    const retryId = window.setTimeout(() => publishActiveWorkspacePortal(portal), 0);
    return () => {
      window.clearTimeout(retryId);
      publishActiveWorkspacePortal(null);
    };
  }, [portal]);

  return null;
}

export function WorkspacePortalStrip({
  defaultPortal,
}: {
  defaultPortal: WorkspacePortalStripPortal;
}) {
  const [portal, setPortal] = useState(defaultPortal);

  useEffect(() => {
    const handleActivePortal = (event: Event) => {
      const next = (event as CustomEvent<WorkspacePortalStripPortal | null>).detail;
      setPortal(next ?? defaultPortal);
    };

    window.addEventListener(ACTIVE_PORTAL_EVENT, handleActivePortal);
    return () => window.removeEventListener(ACTIVE_PORTAL_EVENT, handleActivePortal);
  }, [defaultPortal]);

  return (
    <div className="sticky top-0 z-30 bg-surface border border-border rounded-xl px-4 py-2 flex items-center justify-between text-[13px] shadow-sm">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-text-muted shrink-0">Portal HubSpot:</span>
        <span
          className="font-semibold truncate"
          title={`${portal.typeLabel} · ${portal.label} · Hub ID ${portal.hubId}`}
        >
          {portal.typeLabel} · {portal.label} · Hub ID {portal.hubId}
        </span>
      </div>
      <a
        href={`https://app.hubspot.com/contacts/${portal.hubId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="shrink-0 ml-3 h-8 px-3 rounded-lg bg-surface border border-border-strong font-medium hover:bg-surface-raised"
      >
        Abrir portal HubSpot ↗
      </a>
    </div>
  );
}
