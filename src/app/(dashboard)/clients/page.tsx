import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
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
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
          <p className="mt-1 text-text-muted">
            {error
              ? "Problema de conexão"
              : data?.length
                ? `${data.length} cliente${data.length === 1 ? "" : "s"}`
                : "Cada cliente tem seu workspace, portais HubSpot e iniciativas."}
          </p>
        </div>
      </header>

      {connected && (
        <Alert tone="success">Conectado ao portal Hub {connected}.</Alert>
      )}
      {errorBannerText && <Alert tone="danger">{errorBannerText}</Alert>}
      {error && (
        <Alert tone="danger" title="Supabase">
          {error}
        </Alert>
      )}

      <Panel title="Novo cliente">
        <NewClientForm />
      </Panel>

      <Panel title="Todos os clientes">
        {data && data.length > 0 ? (
          <Table className="min-w-[680px]">
            <THead>
              <tr>
                <Th>Cliente</Th>
                <Th>Portais HubSpot</Th>
                <Th className="w-32">Criado em</Th>
                <Th className="w-52 text-right">Ações</Th>
              </tr>
            </THead>
            <tbody>
              {data.map((c) => (
                <Tr key={c.id}>
                  <Td>
                    {c.workspace_id ? (
                      <Link
                        href={`/workspace/${c.workspace_id}`}
                        className="font-medium text-text-primary hover:text-accent"
                      >
                        {c.name}
                      </Link>
                    ) : (
                      <span className="font-medium">{c.name}</span>
                    )}
                  </Td>
                  <Td>
                    {c.portalSummary.total === 0 ? (
                      <span className="text-text-muted">Nenhum portal conectado</span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="success" dot>
                          {c.portalSummary.active} ativo{c.portalSummary.active === 1 ? "" : "s"}
                          {c.portalSummary.total !== c.portalSummary.active &&
                            ` de ${c.portalSummary.total}`}
                        </Badge>
                        {c.portalSummary.defaultLabel && (
                          <span className="text-[13px] text-text-muted">
                            Padrão: {c.portalSummary.defaultLabel}
                            {c.portalSummary.defaultPortalType &&
                              ` (${
                                HUBSPOT_PORTAL_TYPE_LABELS[c.portalSummary.defaultPortalType] ??
                                c.portalSummary.defaultPortalType
                              })`}
                          </span>
                        )}
                      </div>
                    )}
                  </Td>
                  <Td className="text-text-muted">
                    {new Date(c.created_at).toLocaleDateString("pt-BR")}
                  </Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      {c.workspace_id && (
                        <Link
                          href={`/workspace/${c.workspace_id}`}
                          className={buttonClasses({ size: "sm" })}
                        >
                          Abrir
                        </Link>
                      )}
                      <DeleteClientButton clientId={c.id} clientName={c.name} />
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className="py-6 text-center text-text-muted">
            Nenhum cliente ainda. Adicione o primeiro acima.
          </p>
        )}
      </Panel>
    </div>
  );
}
