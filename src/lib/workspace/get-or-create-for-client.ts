import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

export type Workspace = Database["public"]["Tables"]["workspaces"]["Row"];

// Returns the Workspace for a Client. By invariant (enforced by
// trg_clients_create_workspace + UNIQUE on workspaces.client_id) every Client
// has exactly one Workspace, so this normally just reads. The insert branch is
// defense-in-depth in case the trigger is ever bypassed (e.g. data import).
export async function getOrCreateForClient(clientId: string): Promise<Workspace> {
  const supabase = await createSupabaseServerClient();

  const { data: existing, error: selectErr } = await supabase
    .from("workspaces")
    .select("*")
    .eq("client_id", clientId)
    .maybeSingle();
  if (selectErr) throw new Error(`Workspace lookup failed: ${selectErr.message}`);
  if (existing) return existing;

  const { data: client, error: clientErr } = await supabase
    .from("clients")
    .select("name, created_by")
    .eq("id", clientId)
    .single();
  if (clientErr) throw new Error(`Client lookup failed: ${clientErr.message}`);

  const { data: created, error: insertErr } = await supabase
    .from("workspaces")
    .insert({ client_id: clientId, name: client.name, created_by: client.created_by })
    .select("*")
    .single();
  if (insertErr) throw new Error(`Workspace creation failed: ${insertErr.message}`);
  return created;
}
