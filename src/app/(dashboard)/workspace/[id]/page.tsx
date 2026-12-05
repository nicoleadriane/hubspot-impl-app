import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { formatCost } from "@/lib/format/cost";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadWorkspaceBundle } from "@/lib/workspace/load-workspace-bundle";
import { getHubspotConnectionStatus } from "@/lib/workspace/get-hubspot-connection-status";
import { HUBSPOT_PORTAL_TYPE_LABELS } from "@/lib/workspace/hubspot-portals";
import { listInitiatives } from "@/lib/initiatives/list-initiatives";
import { ConnectHubspotButton } from "../../clients/_components/connect-hubspot-button";
import { UploadContextForm } from "./_components/upload-context-form";
import { DeleteContextButton } from "./_components/delete-context-button";
import { DeleteWorkspaceInitiativeFileButton } from "./_components/delete-workspace-initiative-file-button";
import { InitiativeStatusBadge } from "./_components/initiative-status-badge";
import { ContextPanel } from "./_components/context-panel";
import { MembersPanel } from "./_components/members-panel";

// =============================================================================
// Workspace home — Client-level overview.
//   1. Header       — client name + workspace id + HubSpot connection status
//   2. Iniciativas  — list (status badge + task count) + [+ Nova iniciativa]
//                     Empty state when none exist yet.
//   3. Contexto     — markdown-rendered workspaces.context + last-update meta
//   4. Arquivos     — Workspace Context Files (Client-wide, shared across
//                     every Initiative). Initiative-specific files live on
//                     the Initiative page.
// =============================================================================

type Params = { id: string };
type SearchParams = { hubspot_reconnected?: string; hubspot_error?: string };

const HUBSPOT_ERROR_MESSAGES: Record<string, string> = {
  wrong_portal:
    "Você escolheu outro portal na tela da HubSpot. Nada foi alterado. Clique em Reconectar de novo e escolha o portal certo (confira o Hub ID).",
  unknown_portal: "Esse portal não pertence a este workspace.",
  invalid_grant: "A HubSpot não confirmou a autorização. Tente reconectar de novo.",
  persist_failed: "A HubSpot autorizou, mas falhou ao salvar. Tente reconectar de novo.",
};

const CATEGORY_LABEL: Record<string, string> = {
  context: "context",
  discovery: "discovery",
  output: "output",
  "test-data": "test-data",
};

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const query = await searchParams;

  const bundleResult = await loadWorkspaceBundle({ workspaceId: id });
  if (!bundleResult.ok) notFound();
  const { user, bundle } = bundleResult;
  const { workspace, client } = bundle;
  const hubspotPortals = bundle.hubspotPortals;
  const isOwner = workspace.created_by === user.id;

  // Workspace home keeps using getHubspotConnectionStatus for the rich
  // state enum (disconnected | connected | revoked) the ConnectHubspotButton
  // needs to switch chrome. bundle.hubspot collapses revoked + disconnected.
  const supabase = await createSupabaseServerClient();
  const [hubspotStatus, initiativesResult, { data: taskCounts }, { data: costs }] = await Promise.all([
    getHubspotConnectionStatus(workspace.id),
    listInitiatives({ workspaceId: workspace.id }),
    // Per-Initiative task count via a grouped select. Postgrest can't GROUP BY
    // here, so we pull a slim id list and reduce in JS — cheap at expected volumes.
    supabase
      .from("tasks")
      .select("id, initiative_id")
      .eq("workspace_id", workspace.id),
    supabase
      .from("v_task_costs")
      .select("task_id, total_cost_micro_usd")
      .eq("workspace_id", workspace.id),
  ]);

  const initiatives = initiativesResult.ok ? initiativesResult.data : [];

  // Aggregate task counts and cost totals per Initiative for the listing.
  const tasksByInitiative = new Map<string, string[]>();
  for (const t of taskCounts ?? []) {
    if (!t.initiative_id) continue;
    const list = tasksByInitiative.get(t.initiative_id) ?? [];
    list.push(t.id);
    tasksByInitiative.set(t.initiative_id, list);
  }
  const costByTaskId = new Map<string, number>();
  for (const row of costs ?? []) {
    if (row.task_id && row.total_cost_micro_usd != null) {
      costByTaskId.set(row.task_id, Number(row.total_cost_micro_usd));
    }
  }
  const costByInitiativeId = new Map<string, number>();
  for (const [initiativeId, taskIds] of tasksByInitiative) {
    let sum = 0;
    for (const taskId of taskIds) sum += costByTaskId.get(taskId) ?? 0;
    costByInitiativeId.set(initiativeId, sum);
  }

  // Originating task for the context.md panel: workspaces.context_updated_by_message_id
  // → messages.task_id → tasks.{id,title}. Two cheap roundtrips; PostgREST's
  // embedded-resource form would also work but the join column is nullable.
  let originatingTask: { id: string; title: string; initiativeId: string } | null = null;
  if (workspace.context_updated_by_message_id) {
    const { data: msg } = await supabase
      .from("messages")
      .select("task_id")
      .eq("id", workspace.context_updated_by_message_id)
      .maybeSingle();
    if (msg?.task_id) {
      const { data: t } = await supabase
        .from("tasks")
        .select("id, title, initiative_id")
        .eq("id", msg.task_id)
        .maybeSingle();
      if (t) originatingTask = { id: t.id, title: t.title, initiativeId: t.initiative_id };
    }
  }

  // Workspace page Context Panel shows only Workspace-level Files (per ADR
  // 0005 D3 option (i)). Initiative-level Files render on the Initiative page.
  const contextFiles = bundle.files.filter((f) => f.initiative === null);
  const recentInitiativeFiles = bundle.files
    .filter((f) => f.initiative !== null)
    .sort(
      (a, b) =>
        new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime(),
    )
    .slice(0, 10);
  const initiativeCount = initiatives.length;
  const portalById = new Map(hubspotPortals.map((portal) => [portal.id, portal]));
  const portalsNeedingReconnect = hubspotPortals.filter(
    (portal) => !portal.revokedAt && portal.missingScopes.length > 0,
  );
  const reconnectHref = (hubId: string) =>
    `/api/hubspot/authorize?workspaceId=${workspace.id}&hubId=${encodeURIComponent(hubId)}`;
  const portalLabel = (portal: (typeof hubspotPortals)[number]) =>
    portal.displayName ?? portal.hubDomain ?? `Hub ID ${portal.hubId}`;
  const reconnectedPortal = query.hubspot_reconnected
    ? hubspotPortals.find((portal) => portal.hubId === query.hubspot_reconnected)
    : undefined;
  const hubspotErrorText = query.hubspot_error
    ? (HUBSPOT_ERROR_MESSAGES[query.hubspot_error] ?? "Algo deu errado ao reconectar. Tente de novo.")
    : null;

  return (
    <div className="space-y-4 w-full">
      {reconnectedPortal && (
        <div className="border border-border-darker bg-surface-raised p-2 text-[12px]">
          <strong>✓</strong> Portal {portalLabel(reconnectedPortal)} (Hub ID{" "}
          {reconnectedPortal.hubId}) reconectado.
          {reconnectedPortal.missingScopes.length > 0 && (
            <>
              {" "}
              Ainda faltam permissões: {reconnectedPortal.missingScopes.join(", ")}. Quem
              autorizou precisa ser Super Admin do portal.
            </>
          )}
        </div>
      )}
      {hubspotErrorText && (
        <div className="border border-warning bg-surface-raised p-2 text-[12px]">
          <strong className="text-warning">⚠</strong> {hubspotErrorText}
        </div>
      )}
      {/* Only the Workspace Owner can run the HubSpot OAuth flow (see
          /api/hubspot/authorize), so only they see the reconnect warning.
          Members would see an alert they can't act on. */}
      {isOwner && portalsNeedingReconnect.length > 0 && (
        <div className="border border-warning bg-surface-raised p-2 text-[12px] space-y-1">
          <p>
            <strong className="text-warning">⚠ Permissões novas disponíveis.</strong>{" "}
            {portalsNeedingReconnect.length === 1
              ? "1 portal precisa ser reconectado"
              : `${portalsNeedingReconnect.length} portais precisam ser reconectados`}{" "}
            para o Claude usar os recursos novos (listas, tickets, workflows). Leva menos de 1
            minuto e não apaga nada. Na HubSpot, entre com um usuário Super Admin do portal.
          </p>
          <ul className="list-disc ml-5">
              {portalsNeedingReconnect.map((portal) => (
                <li key={portal.id}>
                  <a href={reconnectHref(portal.hubId)} className="text-accent underline font-semibold">
                    Reconectar {portalLabel(portal)}
                  </a>{" "}
                  <span className="text-text-disabled">
                    · na tela da HubSpot, escolha o portal com Hub ID{" "}
                    <span className="font-mono">{portal.hubId}</span>
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}
      <Panel title={client?.name ?? workspace.name}>
        <div className="text-[11px] text-text-disabled mb-2">
          Workspace ID: <span className="font-mono">{workspace.id}</span>
        </div>
        <div className="flex items-center gap-2 text-[12px]">
          <span className="font-bold">Portal padrão:</span>
          <ConnectHubspotButton
            workspaceId={workspace.id}
            status={hubspotStatus}
            connectedActionLabel="[adicionar portal]"
            connectedActionTitle="Conectar outro portal HubSpot a este workspace"
          />
        </div>
      </Panel>

      <Panel title="Portais HubSpot">
        <div className="flex items-start justify-between gap-3 mb-3">
          <p className="text-text-disabled text-[11px]">
            Cada portal conectado é um ambiente HubSpot deste cliente:
            produção, sandbox, teste ou legado. As próximas iniciativas usam o
            portal padrão.
          </p>
          <ConnectHubspotButton
            workspaceId={workspace.id}
            status={hubspotStatus}
            connectedActionLabel="[adicionar portal]"
            connectedActionTitle="Conectar outro portal HubSpot a este workspace"
          />
        </div>

        {hubspotPortals.length === 0 ? (
          <p className="text-text-disabled text-[12px]">
            Nenhum portal HubSpot conectado ainda.
          </p>
        ) : (
          <table className="w-full border border-border-darker">
            <thead className="bg-surface">
              <tr>
                <Th>Portal</Th>
                <Th className="w-32">Tipo</Th>
                <Th className="w-28">Hub ID</Th>
                <Th className="w-40">Status</Th>
                <Th className="w-36">Atualizado</Th>
                <Th className="w-44"> </Th>
              </tr>
            </thead>
            <tbody>
              {hubspotPortals.map((portal) => (
                <tr key={portal.id} className="border-t border-border-dark">
                  <Td>
                    <span className="font-semibold text-[12px]">
                      {portal.displayName ?? portal.hubDomain ?? `Hub ID ${portal.hubId}`}
                    </span>
                    {portal.isDefault && (
                      <span className="ml-2 px-1 border border-border-darker bg-surface-raised text-[10px]">
                        padrão
                      </span>
                    )}
                  </Td>
                  <Td>
                    <span className="px-1 border border-border-darker bg-surface-raised text-[10px]">
                      {HUBSPOT_PORTAL_TYPE_LABELS[portal.portalType] ??
                        portal.portalType}
                    </span>
                  </Td>
                  <Td className="font-mono text-[11px]">{portal.hubId}</Td>
                  <Td>
                    {portal.revokedAt ? (
                      <span className="text-warning">revogado</span>
                    ) : isOwner && portal.missingScopes.length > 0 ? (
                      <span
                        className="text-warning"
                        title={`Faltam: ${portal.missingScopes.join(", ")}`}
                      >
                        permissões novas disponíveis
                      </span>
                    ) : (
                      <span>conectado</span>
                    )}
                  </Td>
                  <Td className="text-text-disabled">
                    {new Date(portal.lastRefreshedAt).toLocaleString("pt-BR")}
                    <div className="text-[10px]">
                      {portal.authorizedByEmail
                        ? `conectado por ${portal.authorizedByEmail}`
                        : "conectado por: aparece após reconectar"}
                    </div>
                  </Td>
                  <Td>
                    <div className="flex flex-col gap-0.5">
                      {!portal.revokedAt && (
                        <a
                          href={`https://app.hubspot.com/contacts/${portal.hubId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent underline font-semibold"
                        >
                          abrir portal HubSpot
                        </a>
                      )}
                      {isOwner && (
                        <a
                          href={reconnectHref(portal.hubId)}
                          className={
                            portal.revokedAt || portal.missingScopes.length > 0
                              ? "text-accent underline font-semibold"
                              : "text-text-disabled underline text-[11px]"
                          }
                          title={`Reautorizar este portal na HubSpot. Na tela da HubSpot, escolha o Hub ID ${portal.hubId}.`}
                        >
                          reconectar
                        </a>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title="Iniciativas">
        <div className="flex items-center justify-between mb-3">
          <p className="text-text-disabled text-[11px]">
            {initiativeCount === 0
              ? "Cada iniciativa agrupa um trabalho do cliente — pode ser uma reunião, uma implementação grande, ou uma tarefa única."
              : `${initiativeCount} iniciativa${initiativeCount === 1 ? "" : "s"} neste cliente.`}
          </p>
          {hubspotPortals.some((portal) => !portal.revokedAt) ? (
            <Link
              href={`/workspace/${workspace.id}/initiatives/new`}
              className="text-[11px] text-accent underline"
            >
              + Nova iniciativa
            </Link>
          ) : (
            <span className="text-[11px] text-text-disabled">
              conecte um portal para criar iniciativa
            </span>
          )}
        </div>
        {initiativeCount === 0 ? (
          <div className="text-[12px] text-text-disabled border border-border-dark bg-surface-raised p-3">
            <p className="mb-2">Nenhuma iniciativa ainda.</p>
            {hubspotPortals.some((portal) => !portal.revokedAt) ? (
              <p>
                Crie a primeira iniciativa para começar. Cada iniciativa carrega
                seus próprios arquivos (entradas, investigação, entregas) e
                entregas/chats com o Claude.
              </p>
            ) : (
              <p>
                Este cliente ainda não tem portal HubSpot conectado. Conecte o
                portal de produção ou sandbox antes de criar iniciativas.
              </p>
            )}
          </div>
        ) : (
          <table className="w-full border border-border-darker">
            <thead className="bg-surface">
              <tr>
                <Th className="w-32">Status</Th>
                <Th>Nome</Th>
                <Th className="w-44">Portal</Th>
                <Th className="w-20">Tasks</Th>
                <Th className="w-24">Custo</Th>
                <Th className="w-32">Atualizada em</Th>
              </tr>
            </thead>
            <tbody>
              {initiatives.map((i) => (
                <tr key={i.id} className="border-t border-border-dark">
                  <Td>
                    <InitiativeStatusBadge status={i.status} />
                  </Td>
                  <Td>
                    <Link
                      href={`/workspace/${workspace.id}/initiatives/${i.id}`}
                      className="text-accent underline"
                    >
                      {i.name}
                    </Link>
                  </Td>
                  <Td className="font-mono text-[11px] text-text-disabled">
                    {i.hubspot_connection_id
                      ? (portalById.get(i.hubspot_connection_id)?.displayName ??
                        portalById.get(i.hubspot_connection_id)?.hubDomain ??
                        portalById.get(i.hubspot_connection_id)?.hubId ??
                        "portal removido")
                      : "sem portal"}
                  </Td>
                  <Td className="text-text-disabled text-center">
                    {tasksByInitiative.get(i.id)?.length ?? 0}
                  </Td>
                  <Td className="text-text-disabled font-mono text-[11px]">
                    {formatCost(costByInitiativeId.get(i.id) ?? 0)}
                  </Td>
                  <Td className="text-text-disabled">
                    {new Date(i.updated_at).toLocaleDateString("pt-BR")}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title="Arquivos recentes das iniciativas">
        <p className="text-text-disabled text-[11px] mb-3">
          Últimos arquivos adicionados em iniciativas. Cada link abre o arquivo
          direto no workbench da iniciativa.
        </p>

        {recentInitiativeFiles.length === 0 ? (
          <p className="text-text-disabled text-[12px]">
            Nenhum arquivo de iniciativa ainda.
          </p>
        ) : (
          <table className="w-full border border-border-darker">
            <thead className="bg-surface">
              <tr>
                <Th>Arquivo</Th>
                <Th>Iniciativa</Th>
                <Th className="w-28">Pasta</Th>
                <Th className="w-24">Tamanho</Th>
                <Th className="w-36">Enviado</Th>
                <Th className="w-24"> </Th>
              </tr>
            </thead>
            <tbody>
              {recentInitiativeFiles.map((f) => (
                <tr key={f.id} className="border-t border-border-dark">
                  <Td>
                    <Link
                      href={`/workspace/${workspace.id}/initiatives/${f.initiative?.id}?file=${f.id}`}
                      className="text-accent underline"
                    >
                      {f.name}
                    </Link>
                  </Td>
                  <Td>
                    {f.initiative ? (
                      <Link
                        href={`/workspace/${workspace.id}/initiatives/${f.initiative.id}`}
                        className="text-accent underline"
                      >
                        {f.initiative.name}
                      </Link>
                    ) : (
                      <span className="text-text-disabled">—</span>
                    )}
                  </Td>
                  <Td className="font-mono text-[11px]">
                    {CATEGORY_LABEL[f.category] ?? f.category}
                  </Td>
                  <Td>{formatBytes(f.size_bytes)}</Td>
                  <Td className="text-text-disabled">
                    {new Date(f.uploaded_at).toLocaleDateString("pt-BR")}
                  </Td>
                  <Td>
                    <DeleteWorkspaceInitiativeFileButton
                      workspaceId={workspace.id}
                      fileId={f.id}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <MembersPanel workspaceId={workspace.id} isOwner={isOwner} />

      <Panel title="Contexto do cliente">
        <ContextPanel
          workspaceId={workspace.id}
          context={workspace.context}
          contextUpdatedAt={workspace.context_updated_at}
          originatingTask={originatingTask}
        />
      </Panel>

      <Panel title="Arquivos de contexto">
        <p className="text-text-disabled text-[11px] mb-3">
          Arquivos visíveis a todas as tasks deste workspace. Aceita
          .md, .txt, .csv, .json, .pdf, .xlsx (até 25 MB).
        </p>

        <div className="mb-3 pb-3 border-b border-b-border-dark">
          <UploadContextForm workspaceId={workspace.id} />
        </div>

        {contextFiles.length === 0 ? (
          <p className="text-text-disabled">Nenhum arquivo ainda.</p>
        ) : (
          <table className="w-full border border-border-darker">
            <thead className="bg-surface">
              <tr>
                <Th>Arquivo</Th>
                <Th>Tipo</Th>
                <Th>Tamanho</Th>
                <Th>Enviado</Th>
                <Th> </Th>
              </tr>
            </thead>
            <tbody>
              {contextFiles.map((f) => (
                <tr key={f.id} className="border-t border-border-dark">
                  <Td>{f.name}</Td>
                  <Td className="font-mono text-[11px]">{f.mime_type}</Td>
                  <Td>{formatBytes(f.size_bytes)}</Td>
                  <Td>{new Date(f.uploaded_at).toLocaleString("pt-BR")}</Td>
                  <Td>
                    <DeleteContextButton workspaceId={workspace.id} contextFileId={f.id} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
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
    <th
      className={`text-left px-2 py-1 border-b border-border-darker font-bold ${className}`.trim()}
    >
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

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
