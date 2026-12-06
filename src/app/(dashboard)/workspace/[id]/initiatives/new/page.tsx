import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import {
  HUBSPOT_PORTAL_TYPE_LABELS,
  listHubspotPortals,
} from "@/lib/workspace/hubspot-portals";
import { NewInitiativeForm } from "./_components/new-initiative-form";

type Params = { id: string };

export default async function NewInitiativePage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id } = await params;
  const access = await requireWorkspaceMember(id);
  if (!access.ok) notFound();
  const { workspace } = access;
  const portals = await listHubspotPortals(workspace.id);
  const activePortals = portals.filter((portal) => !portal.revokedAt);
  const hasActivePortal = activePortals.length > 0;
  const portalOptions = activePortals.map((portal) => ({
    id: portal.id,
    label: portal.displayName ?? portal.hubDomain ?? `Hub ID ${portal.hubId}`,
    typeLabel: HUBSPOT_PORTAL_TYPE_LABELS[portal.portalType] ?? portal.portalType,
    isDefault: portal.isDefault,
  }));

  return (
    <div className="space-y-4 w-full max-w-2xl">
      <Panel title="Nova iniciativa">
        <p className="text-text-muted text-[13px] mb-3">
          Cliente: <strong>{workspace.name}</strong>
        </p>
        {hasActivePortal ? (
          <NewInitiativeForm workspaceId={workspace.id} portals={portalOptions} />
        ) : (
          <div className="p-3 border border-warning bg-surface-raised text-sm">
            <p className="font-semibold text-warning mb-2">
              Conecte um portal HubSpot antes de criar uma iniciativa.
            </p>
            <p className="text-text-muted">
              Toda iniciativa precisa ter um portal de trabalho inicial deste
              cliente. Volte para o cliente e conecte produção ou sandbox.
            </p>
          </div>
        )}
        <div className="mt-3 pt-3 border-t border-t-border">
          <Link
            href={`/workspace/${workspace.id}`}
            className="text-[13px] text-accent font-medium hover:underline"
          >
            ← Voltar para o cliente
          </Link>
        </div>
      </Panel>
    </div>
  );
}
