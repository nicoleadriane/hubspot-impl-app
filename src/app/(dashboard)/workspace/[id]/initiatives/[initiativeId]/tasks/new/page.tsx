import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import {
  HUBSPOT_PORTAL_TYPE_LABELS,
  listHubspotPortals,
} from "@/lib/workspace/hubspot-portals";
import { NewTaskForm } from "./_components/new-task-form";

type Params = { id: string; initiativeId: string };

export default async function NewTaskPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id: workspaceId, initiativeId } = await params;
  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) notFound();
  if (access.initiative.workspace_id !== workspaceId) notFound();
  const activePortals = (await listHubspotPortals(workspaceId)).filter(
    (portal) => !portal.revokedAt,
  );
  const portalOptions = activePortals.map((portal) => ({
    id: portal.id,
    label: portal.displayName ?? portal.hubDomain ?? `Hub ID ${portal.hubId}`,
    typeLabel: HUBSPOT_PORTAL_TYPE_LABELS[portal.portalType] ?? portal.portalType,
    hubId: portal.hubId,
    isInitial: portal.id === access.initiative.hubspot_connection_id,
  }));

  return (
    <div className="space-y-4 w-full max-w-2xl">
      <Panel title="Nova task">
        <p className="text-text-muted text-[13px] mb-3">
          Iniciativa: <strong>{access.initiative.name}</strong>
        </p>
        <NewTaskForm
          initiativeId={initiativeId}
          initiativeProvider={access.initiative.preferred_provider}
          initiativeDefaultModel={access.initiative.default_model}
          portals={portalOptions}
        />
        <div className="mt-3 pt-3 border-t border-t-border">
          <Link
            href={`/workspace/${workspaceId}/initiatives/${initiativeId}`}
            className="text-[13px] text-accent font-medium hover:underline"
          >
            ← Voltar para a iniciativa
          </Link>
        </div>
      </Panel>
    </div>
  );
}
