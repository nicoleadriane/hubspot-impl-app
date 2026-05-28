import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TaskStatusBadge } from "../../../_components/task-status-badge";

type Params = { id: string; initiativeId: string };

export default async function InitiativeTasksPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id: workspaceId, initiativeId } = await params;
  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) notFound();
  if (access.initiative.workspace_id !== workspaceId) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: tasks } = await supabase
    .from("tasks")
    .select("id, title, status, created_at")
    .eq("initiative_id", initiativeId)
    .order("created_at", { ascending: true });

  const list = tasks ?? [];

  return (
    <Panel title="Tasks">
      <div className="flex items-center justify-between mb-3">
        <p className="text-text-disabled text-[11px]">
          {list.length === 0
            ? "Nenhuma task ainda. Cada task é uma conversa com Claude focada num pedaço da iniciativa."
            : `${list.length} task${list.length === 1 ? "" : "s"} nesta iniciativa.`}
        </p>
        <Link
          href={`/workspace/${workspaceId}/initiatives/${initiativeId}/tasks/new`}
          className="text-[11px] text-accent underline"
        >
          + Nova task
        </Link>
      </div>
      {list.length > 0 && (
        <table className="w-full border border-border-darker">
          <thead className="bg-surface">
            <tr>
              <Th className="w-32">Status</Th>
              <Th>Título</Th>
              <Th className="w-32">Criada em</Th>
            </tr>
          </thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id} className="border-t border-border-dark">
                <Td>
                  <TaskStatusBadge status={t.status} />
                </Td>
                <Td>
                  <Link
                    href={`/workspace/${workspaceId}/initiatives/${initiativeId}?chat=${t.id}`}
                    className="text-accent underline"
                  >
                    {t.title}
                  </Link>
                </Td>
                <Td className="text-text-disabled">
                  {new Date(t.created_at).toLocaleDateString("pt-BR")}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function Th({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th className={`text-left px-2 py-1 border-b border-border-darker font-bold ${className}`.trim()}>
      {children}
    </th>
  );
}

function Td({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <td className={`px-2 py-1 ${className}`.trim()}>{children}</td>;
}
