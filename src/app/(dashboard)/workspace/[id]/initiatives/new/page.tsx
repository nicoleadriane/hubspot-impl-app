import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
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

  return (
    <div className="space-y-4 w-full max-w-2xl">
      <Panel title="Nova iniciativa">
        <p className="text-text-disabled text-[11px] mb-3">
          Workspace: <strong>{workspace.name}</strong>
        </p>
        <NewInitiativeForm workspaceId={workspace.id} />
        <div className="mt-3 pt-3 border-t border-t-border-dark">
          <Link
            href={`/workspace/${workspace.id}`}
            className="text-[11px] text-accent underline"
          >
            ← Voltar para o workspace
          </Link>
        </div>
      </Panel>
    </div>
  );
}
