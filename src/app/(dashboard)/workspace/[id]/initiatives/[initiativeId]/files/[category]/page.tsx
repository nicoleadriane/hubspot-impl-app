import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isInitiativeFileCategory,
  type InitiativeFileCategory,
} from "@/lib/initiative-files/types";
import { UploadInitiativeFileForm } from "../../_components/upload-initiative-file-form";
import { DeleteInitiativeFileButton } from "../../_components/delete-initiative-file-button";

// =============================================================================
// One Initiative File category. Renders an upload form + a table of the
// files in that category only. The four categories share this template via
// the dynamic [category] route segment; an invalid category 404s.
// =============================================================================

type Params = { id: string; initiativeId: string; category: string };

const TITLE: Record<InitiativeFileCategory, string> = {
  context: "Entradas (context)",
  discovery: "Investigação (discovery)",
  output: "Entregas (output)",
  "test-data": "Dados de teste (test-data)",
};

const HINT: Record<InitiativeFileCategory, string> = {
  context:
    "O que veio de fora — transcrições, regras de negócio, prints do cliente. Claude trata como fonte da verdade.",
  discovery:
    "Investigação rolando — JSONs da API, findings, análises de impacto. Claude pode escrever aqui.",
  output:
    "Entregas finais — planos, checklists, de-paras, guias. O que vai pro cliente.",
  "test-data":
    "Amostras pra testar ideias. Claude lê mas não trata como fonte da verdade.",
};

export default async function InitiativeFilesCategoryPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id: workspaceId, initiativeId, category } = await params;

  if (!isInitiativeFileCategory(category)) notFound();

  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) notFound();
  if (access.initiative.workspace_id !== workspaceId) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: files } = await supabase
    .from("initiative_files")
    .select("id, name, mime_type, size_bytes, description, uploaded_at")
    .eq("initiative_id", initiativeId)
    .eq("category", category)
    .order("uploaded_at", { ascending: false });

  const list = files ?? [];

  return (
    <Panel title={TITLE[category]}>
      <p className="text-text-disabled text-[11px] mb-3">{HINT[category]}</p>

      <div className="mb-3 pb-3 border-b border-b-border-dark">
        <UploadInitiativeFileForm
          workspaceId={workspaceId}
          initiativeId={initiativeId}
          category={category}
        />
      </div>

      {list.length === 0 ? (
        <p className="text-text-disabled text-[12px]">Nenhum arquivo nesta categoria.</p>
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
            {list.map((f) => (
              <tr key={f.id} className="border-t border-border-dark">
                <Td>{f.name}</Td>
                <Td className="font-mono text-[11px]">{f.mime_type}</Td>
                <Td>{formatBytes(f.size_bytes)}</Td>
                <Td>{new Date(f.uploaded_at).toLocaleString("pt-BR")}</Td>
                <Td>
                  <DeleteInitiativeFileButton
                    workspaceId={workspaceId}
                    initiativeId={initiativeId}
                    fileId={f.id}
                  />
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

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
