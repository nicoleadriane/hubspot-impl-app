import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { decrypt, encrypt } from "@/lib/crypto/token-cipher";
import type { Database } from "@/lib/supabase/types";

type HubspotConnectionUpdate = Database["public"]["Tables"]["hubspot_connections"]["Update"];

// Refreshes the access_token for a Workspace's HubSpot Connection using the
// stored refresh_token. HubSpot OAuth v3 — POST /oauth/v3/token with
// grant_type=refresh_token. RFC 6749 error format on failure.
//
// Behavior worth knowing:
//   - HubSpot may rotate the refresh_token; we persist whatever comes back.
//   - On `invalid_grant` (user revoked on HubSpot side), revoked_at is set so
//     the next status read surfaces the "reconnect" UI.
//   - This function is internal to the HubSpot API client. Callers go through
//     hubspotFetch in api.ts, which handles refresh transparently.

const TOKEN_URL = "https://api.hubapi.com/oauth/v3/token";

export type RefreshResult =
  | { ok: true; accessToken: string; expiresAt: Date }
  | { ok: false; reason: "not_connected" }
  | { ok: false; reason: "invalid_grant" }
  | { ok: false; reason: "network_error"; message: string }
  | { ok: false; reason: "hubspot_error"; status: number; message: string };

type V3RefreshResponse = {
  token_type: "bearer";
  access_token: string;
  refresh_token?: string;
  expires_in: number;
};

export async function refreshHubspotToken(input: {
  workspaceId: string;
  hubspotConnectionId: string;
}): Promise<RefreshResult> {
  const supabase = createSupabaseAdminClient();

  const { data: row, error: selectErr } = await supabase
    .from("hubspot_connections")
    .select("refresh_token, revoked_at")
    .eq("workspace_id", input.workspaceId)
    .eq("id", input.hubspotConnectionId)
    .maybeSingle();
  if (selectErr) {
    return { ok: false, reason: "network_error", message: selectErr.message };
  }
  if (!row || row.revoked_at) {
    return { ok: false, reason: "not_connected" };
  }

  const refreshToken = decrypt(row.refresh_token);

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: process.env.HUBSPOT_CLIENT_ID!,
    client_secret: process.env.HUBSPOT_CLIENT_SECRET!,
    refresh_token: refreshToken,
  });

  let response: Response;
  try {
    response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
  } catch (err) {
    return {
      ok: false,
      reason: "network_error",
      message: err instanceof Error ? err.message : String(err),
    };
  }

  if (!response.ok) {
    const text = await response.text();
    let parsed: { error?: string } = {};
    try {
      parsed = JSON.parse(text) as { error?: string };
    } catch {
      // Non-JSON error body — treated as generic hubspot_error below.
    }

    if (parsed.error === "invalid_grant") {
      await supabase
        .from("hubspot_connections")
        .update({ revoked_at: new Date().toISOString() })
        .eq("workspace_id", input.workspaceId)
        .eq("id", input.hubspotConnectionId);
      return { ok: false, reason: "invalid_grant" };
    }

    return {
      ok: false,
      reason: "hubspot_error",
      status: response.status,
      message: text,
    };
  }

  const tokens = (await response.json()) as V3RefreshResponse;
  const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);

  const updates: HubspotConnectionUpdate = {
    access_token: encrypt(tokens.access_token),
    expires_at: expiresAt.toISOString(),
    last_refreshed_at: new Date().toISOString(),
    revoked_at: null,
  };
  if (tokens.refresh_token) {
    updates.refresh_token = encrypt(tokens.refresh_token);
  }

  const { error: updateErr } = await supabase
    .from("hubspot_connections")
    .update(updates)
    .eq("workspace_id", input.workspaceId)
    .eq("id", input.hubspotConnectionId);
  if (updateErr) {
    return { ok: false, reason: "network_error", message: updateErr.message };
  }

  return { ok: true, accessToken: tokens.access_token, expiresAt };
}
