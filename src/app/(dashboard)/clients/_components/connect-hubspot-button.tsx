import type { HubspotConnectionStatus } from "@/lib/workspace/get-hubspot-connection-status";

type Props = {
  workspaceId: string | null;
  status: HubspotConnectionStatus;
};

export function ConnectHubspotButton({ workspaceId, status }: Props) {
  if (!workspaceId) {
    return <span className="text-text-disabled">—</span>;
  }

  const authorizeUrl = `/api/hubspot/authorize?workspaceId=${workspaceId}`;

  if (status.state === "connected") {
    return (
      <span className="font-mono">
        <span aria-hidden>✓</span> Hub {status.hubId}
      </span>
    );
  }

  if (status.state === "revoked") {
    return (
      <span>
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
