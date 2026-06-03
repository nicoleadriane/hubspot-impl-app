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
    <div className="sticky top-0 z-30 bg-surface border border-border-darker px-3 py-1.5 flex items-center justify-between text-[11px] shadow-sm">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-text-disabled shrink-0">Portal HubSpot:</span>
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
        className="shrink-0 ml-3 px-2 py-0.5 bg-surface-raised border border-border-darker hover:bg-accent hover:text-accent-text"
      >
        Abrir portal HubSpot ↗
      </a>
    </div>
  );
}
