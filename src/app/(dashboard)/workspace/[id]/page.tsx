import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getHubspotConnectionStatus } from "@/lib/workspace/get-hubspot-connection-status";
import { listContextFiles } from "@/lib/workspace-context/list-context-files";
import { ConnectHubspotButton } from "../../clients/_components/connect-hubspot-button";
import { UploadContextForm } from "./_components/upload-context-form";
import { DeleteContextButton } from "./_components/delete-context-button";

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
  const [{ data: client }, hubspotStatus, contextResult] = await Promise.all([
    supabase
      .from("clients")
      .select("id, name")
      .eq("id", workspace.client_id)
      .maybeSingle(),
    getHubspotConnectionStatus(workspace.id),
    listContextFiles({ workspaceId: workspace.id }),
  ]);

  const contextFiles = contextResult.ok ? contextResult.data : [];
  const contextError = contextResult.ok ? null : contextResult.error;

  return (
    <div className="space-y-4 w-full">
      <Panel title={workspace.name}>
        <p className="text-text-disabled text-[11px]">
          Cliente: {client?.name ?? "—"} · Workspace ID:{" "}
          <span className="font-mono">{workspace.id}</span>
        </p>
      </Panel>

      <Panel title="Portal HubSpot">
        <ConnectHubspotButton workspaceId={workspace.id} status={hubspotStatus} />
      </Panel>

      <Panel title="Contexto compartilhado">
        <p className="text-text-disabled text-[11px] mb-3">
          Arquivos visíveis a todas as tasks deste workspace. Aceita
          .md, .txt, .csv, .json, .pdf, .xlsx (até 25 MB).
        </p>

        <div className="mb-3 pb-3 border-b border-b-border-dark">
          <UploadContextForm workspaceId={workspace.id} />
        </div>

        {contextError && (
          <div className="mb-3 p-2 border border-warning text-warning bg-surface-raised text-[11px]">
            Falha ao listar arquivos: {contextError.kind === "metadata_error" ? contextError.message : contextError.kind}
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

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="text-left px-2 py-1 border-b border-border-darker font-bold">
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
