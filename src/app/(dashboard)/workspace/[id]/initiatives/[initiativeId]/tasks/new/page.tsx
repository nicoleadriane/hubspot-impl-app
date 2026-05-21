import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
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

  return (
    <div className="space-y-4 w-full max-w-2xl">
      <Panel title="Nova task">
        <p className="text-text-disabled text-[11px] mb-3">
          Iniciativa: <strong>{access.initiative.name}</strong>
        </p>
        <NewTaskForm
          initiativeId={initiativeId}
          initiativeProvider={access.initiative.preferred_provider}
          initiativeDefaultModel={access.initiative.default_model}
        />
        <div className="mt-3 pt-3 border-t border-t-border-dark">
          <Link
            href={`/workspace/${workspaceId}/initiatives/${initiativeId}`}
            className="text-[11px] text-accent underline"
          >
            ← Voltar para a iniciativa
          </Link>
        </div>
      </Panel>
    </div>
  );
}
