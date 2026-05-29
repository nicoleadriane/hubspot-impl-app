import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { listHubspotPortals } from "./hubspot-portals";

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
  const portals = await listHubspotPortals(workspaceId);
  const data =
    portals.find((portal) => portal.isDefault) ?? portals[0] ?? null;
  if (!data) return { state: "disconnected" };
  if (data.revokedAt) {
    return {
      state: "revoked",
      hubId: data.hubId,
      hubDomain: data.hubDomain,
      revokedAt: new Date(data.revokedAt),
    };
  }
  return {
    state: "connected",
    hubId: data.hubId,
    hubDomain: data.hubDomain,
    lastRefreshedAt: new Date(data.lastRefreshedAt),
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
    .select("workspace_id, hub_id, hub_domain, last_refreshed_at, revoked_at, is_default, created_at")
    .in("workspace_id", workspaceIds)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw new Error(`HubSpot connection batch lookup failed: ${error.message}`);

  const map = new Map<string, HubspotConnectionStatus>();
  const seen = new Set<string>();
  for (const id of workspaceIds) map.set(id, { state: "disconnected" });
  for (const row of data ?? []) {
    if (seen.has(row.workspace_id)) continue;
    seen.add(row.workspace_id);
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
