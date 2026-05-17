import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type HubspotConnectionStatus =
  | { state: "disconnected" }
  | { state: "connected"; hubId: string; hubDomain: string | null; lastRefreshedAt: Date }
  | { state: "revoked"; hubId: string; hubDomain: string | null; revokedAt: Date };

// Sanitized status for a Workspace's HubSpot Connection — never returns tokens.
// Uses service-role client because RLS on hubspot_connections denies authenticated reads.
// Safe to call from Server Components: only hub_id, hub_domain, and revoked_at are exposed.
export async function getHubspotConnectionStatus(
  workspaceId: string,
): Promise<HubspotConnectionStatus> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("hubspot_connections")
    .select("hub_id, hub_domain, last_refreshed_at, revoked_at")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw new Error(`HubSpot connection status lookup failed: ${error.message}`);
  if (!data) return { state: "disconnected" };
  if (data.revoked_at) {
    return {
      state: "revoked",
      hubId: data.hub_id,
      hubDomain: data.hub_domain,
      revokedAt: new Date(data.revoked_at),
    };
  }
  return {
    state: "connected",
    hubId: data.hub_id,
    hubDomain: data.hub_domain,
    lastRefreshedAt: new Date(data.last_refreshed_at),
  };
}

// Batch variant for list views (e.g. /clients table) — avoids N+1 lookups.
export async function getHubspotConnectionStatusMap(
  workspaceIds: string[],
): Promise<Map<string, HubspotConnectionStatus>> {
  if (workspaceIds.length === 0) return new Map();

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("hubspot_connections")
    .select("workspace_id, hub_id, hub_domain, last_refreshed_at, revoked_at")
    .in("workspace_id", workspaceIds);
  if (error) throw new Error(`HubSpot connection batch lookup failed: ${error.message}`);

  const map = new Map<string, HubspotConnectionStatus>();
  for (const id of workspaceIds) map.set(id, { state: "disconnected" });
  for (const row of data ?? []) {
    if (row.revoked_at) {
      map.set(row.workspace_id, {
        state: "revoked",
        hubId: row.hub_id,
        hubDomain: row.hub_domain,
        revokedAt: new Date(row.revoked_at),
      });
    } else {
      map.set(row.workspace_id, {
        state: "connected",
        hubId: row.hub_id,
        hubDomain: row.hub_domain,
        lastRefreshedAt: new Date(row.last_refreshed_at),
      });
    }
  }
  return map;
}
