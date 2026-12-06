import type { HubspotConnectionStatus } from "@/lib/workspace/get-hubspot-connection-status";
import { buttonClasses } from "@/components/ui/button";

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
  connectedActionLabel = "Reconectar",
  connectedActionTitle = "Reautorizar para atualizar escopos OAuth, se a lista de scopes mudou",
}: Props) {
  if (!workspaceId) {
    return <span className="text-text-muted">—</span>;
  }

  const authorizeUrl = `/api/hubspot/authorize?workspaceId=${workspaceId}`;

  if (status.state === "connected") {
    return (
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1" title={`Hub ID ${status.hubId}`}>
        <span aria-hidden className="h-2 w-2 rounded-full bg-success" />
        <span className="font-medium text-text-primary">
          {status.hubDomain ?? `Hub ${status.hubId}`}
        </span>
        <span className="text-text-muted">· verificado {formatRelative(status.lastRefreshedAt)}</span>
        <a
          href={authorizeUrl}
          className="text-accent font-medium hover:underline"
          title={connectedActionTitle}
        >
          {connectedActionLabel}
        </a>
      </span>
    );
  }

  if (status.state === "revoked") {
    return (
      <span
        className="inline-flex flex-wrap items-center gap-2"
        title={status.hubDomain ?? `Hub ID ${status.hubId}`}
      >
        <span className="font-medium text-warning">Conexão revogada</span>
        <a href={authorizeUrl} className={buttonClasses({ size: "sm" })}>
          Reconectar
        </a>
      </span>
    );
  }

  return (
    <a href={authorizeUrl} className={buttonClasses({ variant: "primary", size: "sm" })}>
      Conectar portal HubSpot
    </a>
  );
}
