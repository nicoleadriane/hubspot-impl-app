import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { encrypt } from "@/lib/crypto/token-cipher";

export type HubspotTokens = {
  hubId: string;
  hubDomain: string;
  accountType?: string | null;
  portalType?: string;
  dataHostingLocation?: string | null;
  uiDomain?: string | null;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scopes: string;
  // HubSpot user who clicked "authorize" (from token introspection).
  authorizedByEmail?: string | null;
  authorizedByHubspotUserId?: string | null;
};

// Writes a HubSpot Connection for a Workspace. Used by both the initial OAuth
// callback and any future re-connect path (same workspace, new tokens).
//
// Uses the service-role client because RLS denies all writes on
// hubspot_connections to authenticated roles — only this module touches it.
//
// On re-connect, revoked_at is reset to null and last_refreshed_at is bumped.
// Token rotation during refresh is out of scope for this PR (deferred to a
// dedicated refresh handler — see CONTEXT.md "Deferred to prod hardening").
export async function upsertHubspotConnection(
  workspaceId: string,
  tokens: HubspotTokens,
): Promise<string> {
  const supabase = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const [existingResult, existingDefaultResult] = await Promise.all([
    supabase
      .from("hubspot_connections")
      .select("id, is_default")
      .eq("workspace_id", workspaceId)
      .eq("hub_id", tokens.hubId)
      .maybeSingle(),
    supabase
      .from("hubspot_connections")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("is_default", true)
      .maybeSingle(),
  ]);
  if (existingResult.error) {
    throw new Error(`HubSpot connection lookup failed: ${existingResult.error.message}`);
  }
  if (existingDefaultResult.error) {
    throw new Error(
      `HubSpot default connection lookup failed: ${existingDefaultResult.error.message}`,
    );
  }
  const existing = existingResult.data;
  const existingDefault = existingDefaultResult.data;
  const isDefault = existing?.is_default ?? !existingDefault;

  const { data, error } = await supabase
    .from("hubspot_connections")
    .upsert(
      {
        workspace_id: workspaceId,
        hub_id: tokens.hubId,
        hub_domain: tokens.hubDomain,
        display_name: tokens.hubDomain,
        account_type: tokens.accountType ?? null,
        portal_type: tokens.portalType ?? "unknown",
        data_hosting_location: tokens.dataHostingLocation ?? null,
        ui_domain: tokens.uiDomain ?? null,
        is_default: isDefault,
        access_token: encrypt(tokens.accessToken),
        refresh_token: encrypt(tokens.refreshToken),
        expires_at: tokens.expiresAt.toISOString(),
        scopes: tokens.scopes,
        authorized_by_email: tokens.authorizedByEmail ?? null,
        authorized_by_hubspot_user_id: tokens.authorizedByHubspotUserId ?? null,
        last_refreshed_at: now,
        revoked_at: null,
      },
      { onConflict: "workspace_id,hub_id" },
    )
    .select("id")
    .single();
  if (error) throw new Error(`HubSpot connection upsert failed: ${error.message}`);
  if (!data) throw new Error("HubSpot connection upsert returned no row");
  return data.id;
}
