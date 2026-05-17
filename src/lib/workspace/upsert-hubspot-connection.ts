import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { encrypt } from "@/lib/crypto/token-cipher";

export type HubspotTokens = {
  hubId: string;
  hubDomain: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scopes: string;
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
): Promise<void> {
  const supabase = createSupabaseAdminClient();
  const now = new Date().toISOString();

  const { error } = await supabase
    .from("hubspot_connections")
    .upsert(
      {
        workspace_id: workspaceId,
        hub_id: tokens.hubId,
        hub_domain: tokens.hubDomain,
        access_token: encrypt(tokens.accessToken),
        refresh_token: encrypt(tokens.refreshToken),
        expires_at: tokens.expiresAt.toISOString(),
        scopes: tokens.scopes,
        last_refreshed_at: now,
        revoked_at: null,
      },
      { onConflict: "workspace_id" },
    );
  if (error) throw new Error(`HubSpot connection upsert failed: ${error.message}`);
}
