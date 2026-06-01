import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  HUBSPOT_PORTAL_TYPE_LABELS,
  getHubspotPortalSummaryMap,
  type HubspotPortalSummary,
} from "@/lib/workspace/hubspot-portals";
import { NewClientForm } from "./_components/new-client-form";
import { DeleteClientButton } from "./_components/delete-client-button";

type ClientRow = {
  id: string;
  name: string;
  created_at: string;
  workspace_id: string | null;
  portalSummary: HubspotPortalSummary;
};

async function loadClients(): Promise<{ data: ClientRow[] | null; error: string | null }> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return {
      data: null,
      error:
        "Supabase not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local — see SETUP_SUPABASE.md.",
    };
  }

  const supabase = await createSupabaseServerClient();

  const { data: clientsData, error: clientsErr } = await supabase
    .from("clients")
    .select("id, name, created_at")
    .order("created_at", { ascending: false });

  if (clientsErr) return { data: null, error: clientsErr.message };
  if (!clientsData || clientsData.length === 0) return { data: [], error: null };

  const clientIds = clientsData.map((c) => c.id);
  const { data: workspacesData, error: wsErr } = await supabase
    .from("workspaces")
    .select("id, client_id")
    .in("client_id", clientIds);
  if (wsErr) return { data: null, error: wsErr.message };

  const workspaceByClient = new Map<string, string>();
  for (const w of workspacesData ?? []) workspaceByClient.set(w.client_id, w.id);

  const workspaceIds = Array.from(workspaceByClient.values());
  const portalSummaryMap = await getHubspotPortalSummaryMap(workspaceIds);

  const rows: ClientRow[] = clientsData.map((c) => {
    const workspace_id = workspaceByClient.get(c.id) ?? null;
    return {
      id: c.id,
      name: c.name,
      created_at: c.created_at,
      workspace_id,
      portalSummary: workspace_id
        ? portalSummaryMap.get(workspace_id) ??
          { total: 0, active: 0, defaultLabel: null, defaultPortalType: null }
        : { total: 0, active: 0, defaultLabel: null, defaultPortalType: null },
    };
  });

  return { data: rows, error: null };
}

const errorMessages: Record<string, string> = {
  access_denied: "Você cancelou a conexão.",
  invalid_grant: "Algo deu errado. Tente reconectar.",
  state_mismatch: "Sessão expirou. Tente de novo.",
  forbidden: "Você não tem permissão para conectar este workspace.",
  missing_workspace: "Workspace inválido.",
  persist_failed: "Conexão estabelecida mas falhou ao salvar. Tente novamente.",
};

type SearchParams = { connected?: string; error?: string };

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { connected, error: errorCode } = await searchParams;
  const { data, error } = await loadClients();

  const errorBannerText = errorCode
    ? errorMessages[errorCode] ?? "Algo deu errado. Tente de novo."
    : null;

  return (
    <Panel title="Clientes" className="w-full">
      <div className="mb-3 pb-3 border-b border-b-border-dark">
        <NewClientForm />
      </div>

      {connected && (
        <div className="mb-3 p-2 border border-border-dark bg-surface-raised">
          <strong>✓</strong> Conectado ao Portal Hub {connected}.
        </div>
      )}

      {errorBannerText && (
        <div className="mb-3 p-2 border border-warning text-warning bg-surface-raised">
          <strong>⚠</strong> {errorBannerText}
        </div>
      )}

      <p className="text-text-disabled mb-2">
        {error
          ? "Problema de conexão"
          : data?.length
            ? `${data.length} cliente${data.length === 1 ? "" : "s"}`
            : "Nenhum cliente ainda."}
      </p>

      {error && (
        <div className="mb-3 p-2 border border-warning text-warning bg-surface-raised">
          <strong>Supabase:</strong> {error}
        </div>
      )}

      <table className="w-full border border-border-darker">
        <thead className="bg-surface">
          <tr>
            <Th>Name</Th>
            <Th>Portais HubSpot</Th>
            <Th>Criado em</Th>
            <Th>Ações</Th>
          </tr>
        </thead>
        <tbody>
          {data && data.length > 0 ? (
            data.map((c) => (
              <tr key={c.id} className="border-t border-border-dark">
                <Td>
                  {c.workspace_id ? (
                    <Link href={`/workspace/${c.workspace_id}`} className="underline">
                      {c.name}
                    </Link>
                  ) : (
                    c.name
                  )}
                </Td>
                <Td>
                  {c.portalSummary.total === 0 ? (
                    <span className="text-text-disabled">nenhum portal conectado</span>
                  ) : (
                    <span>
                      <strong>{c.portalSummary.active}</strong> ativo
                      {c.portalSummary.active === 1 ? "" : "s"}
                      {c.portalSummary.total !== c.portalSummary.active && (
                        <span className="text-text-disabled">
                          {" "}
                          de {c.portalSummary.total}
                        </span>
                      )}
                      {c.portalSummary.defaultLabel && (
                        <span className="text-text-disabled">
                          {" "}
                          · padrão: {c.portalSummary.defaultLabel}
                          {c.portalSummary.defaultPortalType && (
                            <>
                              {" "}
                              (
                              {HUBSPOT_PORTAL_TYPE_LABELS[
                                c.portalSummary.defaultPortalType
                              ] ?? c.portalSummary.defaultPortalType}
                              )
                            </>
                          )}
                        </span>
                      )}
                    </span>
                  )}
                </Td>
                <Td>{new Date(c.created_at).toLocaleDateString("pt-BR")}</Td>
                <Td>
                  {c.workspace_id && (
                    <Link
                      href={`/workspace/${c.workspace_id}`}
                      className="text-accent underline mr-3"
                    >
                      abrir cliente
                    </Link>
                  )}
                  <DeleteClientButton clientId={c.id} clientName={c.name} />
                </Td>
              </tr>
            ))
          ) : (
            <tr>
              <td
                colSpan={4}
                className="p-4 text-center text-text-disabled border-t border-border-dark"
              >
                No data
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </Panel>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="text-left px-2 py-1 border-b border-border-darker font-bold">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-2 py-1">{children}</td>;
}
