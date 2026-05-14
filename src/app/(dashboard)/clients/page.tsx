import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function loadClients() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return {
      data: null,
      error:
        "Supabase not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local — see SETUP_SUPABASE.md.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("clients")
    .select("id, name, hubspot_portal_id, created_at")
    .order("created_at", { ascending: false });

  return { data, error: error?.message ?? null };
}

export default async function ClientsPage() {
  const { data, error } = await loadClients();

  return (
    <Panel title="Clients" className="w-full">
      <div className="flex items-center justify-between mb-3">
        <p className="text-text-disabled">
          {error ? "Connection issue" : data?.length ? `${data.length} client(s)` : "No clients yet."}
        </p>
        <Button type="button">+ New client</Button>
      </div>

      {error && (
        <div className="mb-3 p-2 border border-warning text-warning bg-surface-raised">
          <strong>Supabase:</strong> {error}
        </div>
      )}

      <table className="w-full border border-border-darker">
        <thead className="bg-surface">
          <tr>
            <Th>Name</Th>
            <Th>HubSpot portal</Th>
            <Th>Created</Th>
          </tr>
        </thead>
        <tbody>
          {data && data.length > 0 ? (
            data.map((c) => (
              <tr key={c.id} className="border-t border-border-dark">
                <Td>{c.name}</Td>
                <Td>{c.hubspot_portal_id ?? "—"}</Td>
                <Td>{new Date(c.created_at).toLocaleDateString("pt-BR")}</Td>
              </tr>
            ))
          ) : (
            <tr>
              <td
                colSpan={3}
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
