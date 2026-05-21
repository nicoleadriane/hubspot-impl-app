import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { isInitiativeStatus } from "@/lib/initiatives/types";
import { InitiativeActions } from "./_components/initiative-actions";

// =============================================================================
// Initiative overview — landing page when the user clicks an Initiative.
// Just description + status switcher + delete. Tasks and Files live in
// sibling routes accessed through the layout sidebar.
// =============================================================================

type Params = { id: string; initiativeId: string };

export default async function InitiativeOverviewPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id: workspaceId, initiativeId } = await params;
  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) notFound();
  if (access.initiative.workspace_id !== workspaceId) notFound();
  const initiative = access.initiative;
  const status = isInitiativeStatus(initiative.status) ? initiative.status : "open";

  return (
    <Panel title="Visão geral">
      {initiative.description ? (
        <p className="text-[12px] text-text-secondary whitespace-pre-wrap mb-3">
          {initiative.description}
        </p>
      ) : (
        <p className="text-[12px] text-text-disabled mb-3">
          Sem descrição. Use as seções na esquerda — Tasks pra conversar com o
          Claude, e as categorias de arquivos pra alimentar a iniciativa com
          entradas, investigação e entregas.
        </p>
      )}
      <InitiativeActions
        workspaceId={workspaceId}
        initiativeId={initiativeId}
        status={status}
        preferredProvider={initiative.preferred_provider}
        defaultModel={initiative.default_model}
      />
    </Panel>
  );
}
