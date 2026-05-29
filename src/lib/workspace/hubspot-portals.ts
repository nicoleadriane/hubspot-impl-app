import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type HubspotPortal = {
  id: string;
  workspaceId: string;
  hubId: string;
  hubDomain: string | null;
  displayName: string | null;
  isDefault: boolean;
  revokedAt: string | null;
  lastRefreshedAt: string;
  createdAt: string;
};

export type ActiveHubspotPortal = HubspotPortal & {
  revokedAt: null;
};

function mapPortal(row: {
  id: string;
  workspace_id: string;
  hub_id: string;
  hub_domain: string | null;
  display_name: string | null;
  is_default: boolean;
  revoked_at: string | null;
  last_refreshed_at: string;
  created_at: string;
}): HubspotPortal {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    hubId: row.hub_id,
    hubDomain: row.hub_domain,
    displayName: row.display_name,
    isDefault: row.is_default,
    revokedAt: row.revoked_at,
    lastRefreshedAt: row.last_refreshed_at,
    createdAt: row.created_at,
  };
}

export async function listHubspotPortals(workspaceId: string): Promise<HubspotPortal[]> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("hubspot_connections")
    .select(
      "id, workspace_id, hub_id, hub_domain, display_name, is_default, revoked_at, last_refreshed_at, created_at",
    )
    .eq("workspace_id", workspaceId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw new Error(`HubSpot portals lookup failed: ${error.message}`);
  return (data ?? []).map(mapPortal);
}

export async function getDefaultHubspotPortal(
  workspaceId: string,
): Promise<ActiveHubspotPortal | null> {
  const portals = await listHubspotPortals(workspaceId);
  const active = portals.filter((portal): portal is ActiveHubspotPortal => !portal.revokedAt);
  return active.find((portal) => portal.isDefault) ?? active[0] ?? null;
}

export async function getHubspotPortalForInitiative(input: {
  workspaceId: string;
  hubspotConnectionId: string | null;
}): Promise<ActiveHubspotPortal | null> {
  const supabase = createSupabaseAdminClient();
  if (input.hubspotConnectionId) {
    const { data, error } = await supabase
      .from("hubspot_connections")
      .select(
        "id, workspace_id, hub_id, hub_domain, display_name, is_default, revoked_at, last_refreshed_at, created_at",
      )
      .eq("workspace_id", input.workspaceId)
      .eq("id", input.hubspotConnectionId)
      .maybeSingle();
    if (error) throw new Error(`HubSpot portal lookup failed: ${error.message}`);
    if (data && !data.revoked_at) return mapPortal(data) as ActiveHubspotPortal;
  }

  return getDefaultHubspotPortal(input.workspaceId);
}
