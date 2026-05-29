import type { HubspotConnectionStatus } from "@/lib/workspace/get-hubspot-connection-status";

type Props = {
  workspaceId: string | null;
  status: HubspotConnectionStatus;
  connectedActionLabel?: string;
  connectedActionTitle?: string;
};

// PT-BR relative time, server-rendered. Coarse enough to be stable across renders.
function formatRelative(past: Date, now: Date = new Date()): string {
  const diffSec = Math.max(0, Math.floor((now.getTime() - past.getTime()) / 1000));
  if (diffSec < 60) return "agora";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `há ${diffHr} h`;
  const diffDay = Math.floor(diffHr / 24);
  return `há ${diffDay} d`;
}

export function ConnectHubspotButton({
  workspaceId,
  status,
  connectedActionLabel = "[reconectar]",
  connectedActionTitle = "Re-autorizar para atualizar escopos OAuth (necessário se a lista de scopes mudou)",
}: Props) {
  if (!workspaceId) {
    return <span className="text-text-disabled">—</span>;
  }

  const authorizeUrl = `/api/hubspot/authorize?workspaceId=${workspaceId}`;

  if (status.state === "connected") {
    return (
      <span className="font-mono" title={`Hub ID ${status.hubId}`}>
        <span aria-hidden>✓</span> {status.hubDomain ?? `Hub ${status.hubId}`}{" "}
        <span className="text-text-disabled">· verificado {formatRelative(status.lastRefreshedAt)}</span>{" "}
        <a
          href={authorizeUrl}
          className="text-text-disabled underline text-[10px] ml-1"
          title={connectedActionTitle}
        >
          {connectedActionLabel}
        </a>
      </span>
    );
  }

  if (status.state === "revoked") {
    return (
      <span title={status.hubDomain ?? `Hub ID ${status.hubId}`}>
        <span className="text-warning">
          <span aria-hidden>⚠</span> Revoked
        </span>{" "}
        <a href={authorizeUrl} className="underline">
          Reconnect
        </a>
      </span>
    );
  }

  return (
    <a
      href={authorizeUrl}
      className="inline-block px-2 py-0.5 bg-surface-raised border border-border-dark hover:bg-surface"
    >
      Connect HubSpot
    </a>
  );
}
