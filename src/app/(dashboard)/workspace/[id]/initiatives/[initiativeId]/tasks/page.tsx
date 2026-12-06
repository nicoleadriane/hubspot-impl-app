import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { Table, THead, Th, Td } from "@/components/ui/table";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  HUBSPOT_PORTAL_TYPE_LABELS,
  listHubspotPortals,
} from "@/lib/workspace/hubspot-portals";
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
  const [tasksResult, portals] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, status, hubspot_connection_id, created_at")
      .eq("initiative_id", initiativeId)
      .order("created_at", { ascending: true }),
    listHubspotPortals(workspaceId),
  ]);

  const list = tasksResult.data ?? [];
  const portalById = new Map(portals.map((portal) => [portal.id, portal]));

  return (
    <Panel title="Tasks">
      <div className="flex items-center justify-between mb-3">
        <p className="text-text-muted text-[13px]">
          {list.length === 0
            ? "Nenhuma task ainda. Cada task é uma conversa com Claude focada num pedaço da iniciativa."
            : `${list.length} task${list.length === 1 ? "" : "s"} nesta iniciativa.`}
        </p>
        <Link
          href={`/workspace/${workspaceId}/initiatives/${initiativeId}/tasks/new`}
          className="text-[13px] text-accent font-medium hover:underline"
        >
          + Nova task
        </Link>
      </div>
      {list.length > 0 && (
        <Table>
          <THead>
            <tr>
              <Th className="w-32">Status</Th>
              <Th>Título</Th>
              <Th className="w-52">Portal</Th>
              <Th className="w-32">Criada em</Th>
            </tr>
          </THead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id} className="border-b border-border last:border-b-0 hover:bg-surface-raised/40">
                <Td>
                  <TaskStatusBadge status={t.status} />
                </Td>
                <Td>
                  <Link
                    href={`/workspace/${workspaceId}/initiatives/${initiativeId}?chat=${t.id}`}
                    className="text-accent font-medium hover:underline"
                  >
                    {t.title}
                  </Link>
                </Td>
                <Td className="text-[13px]">
                  {t.hubspot_connection_id ? (
                    <PortalCell portal={portalById.get(t.hubspot_connection_id) ?? null} />
                  ) : (
                    <span className="text-warning">sem portal</span>
                  )}
                </Td>
                <Td className="text-text-muted">
                  {new Date(t.created_at).toLocaleDateString("pt-BR")}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Panel>
  );
}

function PortalCell({
  portal,
}: {
  portal:
    | {
        hubDomain: string | null;
        hubId: string;
        displayName: string | null;
        portalType: string;
        revokedAt: string | null;
      }
    | null;
}) {
  if (!portal) return <span className="text-warning">portal removido</span>;
  return (
    <span>
      <span className="font-semibold">
        {HUBSPOT_PORTAL_TYPE_LABELS[portal.portalType] ?? portal.portalType}
      </span>{" "}
      · {portal.displayName ?? portal.hubDomain ?? `Hub ID ${portal.hubId}`}
      {portal.revokedAt && <span className="text-warning"> · revogado</span>}
    </span>
  );
}


