import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getMissingHubspotScopes } from "@/lib/hubspot/scopes";

export type HubspotPortal = {
  id: string;
  workspaceId: string;
  hubId: string;
  hubDomain: string | null;
  displayName: string | null;
  accountType: string | null;
  portalType: string;
  dataHostingLocation: string | null;
  uiDomain: string | null;
  isDefault: boolean;
  revokedAt: string | null;
  lastRefreshedAt: string;
  createdAt: string;
  // Scopes the app asks for today that this connection didn't get when it was
  // authorized. Non-empty = the consultant should click "Reconectar".
  missingScopes: string[];
  // HubSpot user who last authorized this connection (null for connections
  // made before migration 0022 until they reconnect).
  authorizedByEmail: string | null;
};

export type ActiveHubspotPortal = HubspotPortal & {
  revokedAt: null;
};

export type HubspotPortalSummary = {
  total: number;
  active: number;
  defaultLabel: string | null;
  defaultPortalType: string | null;
};

export const HUBSPOT_PORTAL_TYPE_LABELS: Record<string, string> = {
  production: "Produção",
  sandbox: "Sandbox",
  developer_test: "Teste",
  app_developer: "App developer",
  unknown: "Não classificado",
};

function mapPortal(row: {
  id: string;
  workspace_id: string;
  hub_id: string;
  hub_domain: string | null;
  display_name: string | null;
  account_type: string | null;
  portal_type: string;
  data_hosting_location: string | null;
  ui_domain: string | null;
  is_default: boolean;
  revoked_at: string | null;
  last_refreshed_at: string;
  created_at: string;
  scopes: string;
  authorized_by_email: string | null;
}): HubspotPortal {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    hubId: row.hub_id,
    hubDomain: row.hub_domain,
    displayName: row.display_name,
    accountType: row.account_type,
    portalType: row.portal_type,
    dataHostingLocation: row.data_hosting_location,
    uiDomain: row.ui_domain,
    isDefault: row.is_default,
    revokedAt: row.revoked_at,
    lastRefreshedAt: row.last_refreshed_at,
    createdAt: row.created_at,
    missingScopes: getMissingHubspotScopes(row.scopes),
    authorizedByEmail: row.authorized_by_email,
  };
}

export async function listHubspotPortals(workspaceId: string): Promise<HubspotPortal[]> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("hubspot_connections")
    .select(
      "id, workspace_id, hub_id, hub_domain, display_name, account_type, portal_type, data_hosting_location, ui_domain, is_default, revoked_at, last_refreshed_at, created_at, scopes, authorized_by_email",
    )
    .eq("workspace_id", workspaceId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw new Error(`HubSpot portals lookup failed: ${error.message}`);
  return (data ?? []).map(mapPortal);
}

export async function getHubspotPortalSummaryMap(
  workspaceIds: string[],
): Promise<Map<string, HubspotPortalSummary>> {
  const map = new Map<string, HubspotPortalSummary>();
  for (const workspaceId of workspaceIds) {
    map.set(workspaceId, { total: 0, active: 0, defaultLabel: null, defaultPortalType: null });
  }
  if (workspaceIds.length === 0) return map;

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("hubspot_connections")
    .select(
      "workspace_id, hub_id, hub_domain, display_name, portal_type, is_default, revoked_at, created_at",
    )
    .in("workspace_id", workspaceIds)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw new Error(`HubSpot portal summary lookup failed: ${error.message}`);

  for (const row of data ?? []) {
    const summary = map.get(row.workspace_id) ?? {
      total: 0,
      active: 0,
      defaultLabel: null,
      defaultPortalType: null,
    };
    summary.total += 1;
    if (!row.revoked_at) {
      summary.active += 1;
      if (!summary.defaultLabel || row.is_default) {
        summary.defaultLabel = row.display_name ?? row.hub_domain ?? `Hub ID ${row.hub_id}`;
        summary.defaultPortalType = row.portal_type;
      }
    }
    map.set(row.workspace_id, summary);
  }

  return map;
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
        "id, workspace_id, hub_id, hub_domain, display_name, account_type, portal_type, data_hosting_location, ui_domain, is_default, revoked_at, last_refreshed_at, created_at, scopes, authorized_by_email",
      )
      .eq("workspace_id", input.workspaceId)
      .eq("id", input.hubspotConnectionId)
      .maybeSingle();
    if (error) throw new Error(`HubSpot portal lookup failed: ${error.message}`);
    if (data && !data.revoked_at) return mapPortal(data) as ActiveHubspotPortal;
  }

  return getDefaultHubspotPortal(input.workspaceId);
}

export async function getActiveHubspotPortal(input: {
  workspaceId: string;
  hubspotConnectionId: string | null;
}): Promise<ActiveHubspotPortal | null> {
  if (!input.hubspotConnectionId) return null;

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("hubspot_connections")
    .select(
      "id, workspace_id, hub_id, hub_domain, display_name, account_type, portal_type, data_hosting_location, ui_domain, is_default, revoked_at, last_refreshed_at, created_at, scopes, authorized_by_email",
    )
    .eq("workspace_id", input.workspaceId)
    .eq("id", input.hubspotConnectionId)
    .maybeSingle();
  if (error) throw new Error(`HubSpot portal lookup failed: ${error.message}`);
  if (!data || data.revoked_at) return null;
  return mapPortal(data) as ActiveHubspotPortal;
}
