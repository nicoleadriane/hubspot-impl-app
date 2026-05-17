import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getHubspotConnectionStatus } from "@/lib/workspace/get-hubspot-connection-status";
import { listContextFiles } from "@/lib/workspace-context/list-context-files";
import { ConnectHubspotButton } from "../../clients/_components/connect-hubspot-button";
import { UploadContextForm } from "./_components/upload-context-form";
import { DeleteContextButton } from "./_components/delete-context-button";
import { TaskStatusBadge } from "./_components/task-status-badge";
import { ContextPanel } from "./_components/context-panel";

// =============================================================================
// Workspace home (PR 10 redesign, plan D11b). Four vertical sections in
// Win95 panels:
//   1. Header     — client name + workspace id + HubSpot connection status
//   2. Tasks      — full table with status badge + [+ Nova task]
//   3. Contexto   — markdown-rendered workspaces.context + last-update meta
//   4. Arquivos   — upload form + files table (unchanged from prior version)
// =============================================================================

type Params = { id: string };

export default async function WorkspacePage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id } = await params;

  const access = await requireWorkspaceMember(id);
  if (!access.ok) {
    if (access.reason === "not_signed_in") notFound();
    notFound();
  }
  const { workspace } = access;

  const supabase = await createSupabaseServerClient();
  const [{ data: client }, hubspotStatus, contextResult, { data: tasks }] = await Promise.all([
    supabase
      .from("clients")
      .select("id, name")
      .eq("id", workspace.client_id)
      .maybeSingle(),
    getHubspotConnectionStatus(workspace.id),
    listContextFiles({ workspaceId: workspace.id }),
    supabase
      .from("tasks")
      .select("id, title, status, created_at")
      .eq("workspace_id", workspace.id)
      .order("created_at", { ascending: false }),
  ]);

  // Originating task for the context.md panel: workspaces.context_updated_by_message_id
  // → messages.task_id → tasks.{id,title}. Two cheap roundtrips; PostgREST's
  // embedded-resource form would also work but the join column is nullable.
  let originatingTask: { id: string; title: string } | null = null;
  if (workspace.context_updated_by_message_id) {
    const { data: msg } = await supabase
      .from("messages")
      .select("task_id")
      .eq("id", workspace.context_updated_by_message_id)
      .maybeSingle();
    if (msg?.task_id) {
      const { data: t } = await supabase
        .from("tasks")
        .select("id, title")
        .eq("id", msg.task_id)
        .maybeSingle();
      if (t) originatingTask = { id: t.id, title: t.title };
    }
  }

  const contextFiles = contextResult.ok ? contextResult.data : [];
  const contextError = contextResult.ok ? null : contextResult.error;
  const taskCount = tasks?.length ?? 0;

  return (
    <div className="space-y-4 w-full">
      <Panel title={client?.name ?? workspace.name}>
        <div className="text-[11px] text-text-disabled mb-2">
          Workspace ID: <span className="font-mono">{workspace.id}</span>
        </div>
        <div className="flex items-center gap-2 text-[12px]">
          <span className="font-bold">HubSpot:</span>
          <ConnectHubspotButton workspaceId={workspace.id} status={hubspotStatus} />
        </div>
      </Panel>

      <Panel title="Tasks">
        <div className="flex items-center justify-between mb-3">
          <p className="text-text-disabled text-[11px]">
            {taskCount === 0
              ? "Cada task é uma conversa com Claude focada num pedaço da implementação."
              : `${taskCount} task${taskCount === 1 ? "" : "s"} neste workspace.`}
          </p>
          <Link
            href={`/workspace/${workspace.id}/tasks/new`}
            className="text-[11px] text-accent underline"
          >
            + Nova task
          </Link>
        </div>
        {taskCount === 0 ? (
          <p className="text-text-disabled text-[12px]">Nenhuma task ainda.</p>
        ) : (
          <table className="w-full border border-border-darker">
            <thead className="bg-surface">
              <tr>
                <Th className="w-32">Status</Th>
                <Th>Título</Th>
                <Th className="w-32">Criada em</Th>
              </tr>
            </thead>
            <tbody>
              {tasks!.map((t) => (
                <tr key={t.id} className="border-t border-border-dark">
                  <Td>
                    <TaskStatusBadge status={t.status} />
                  </Td>
                  <Td>
                    <Link
                      href={`/workspace/${workspace.id}/tasks/${t.id}`}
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

        {contextError && (
          <div className="mb-3 p-2 border border-warning text-warning bg-surface-raised text-[11px]">
            Falha ao listar arquivos:{" "}
            {contextError.kind === "metadata_error" ? contextError.message : contextError.kind}
          </div>
        )}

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
