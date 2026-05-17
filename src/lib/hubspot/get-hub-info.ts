// Introspects an access token to recover hub_id, scopes, and account metadata.
// This endpoint is still under /oauth/v1/ (HubSpot has not migrated it to v3).
// Docs: https://developers.hubspot.com/docs/guides/apps/authentication/oauth-quickstart-guide

const INTROSPECT_BASE = "https://api.hubapi.com/oauth/v1/access-tokens";

export type HubInfo = {
  hub_id: number;
  hub_domain: string;
  scopes: string[];
  app_id: number;
  expires_in: number;
  user: string;
  user_id: number;
  token_type: "access";
};

export async function getHubInfo(accessToken: string): Promise<HubInfo> {
  const res = await fetch(`${INTROSPECT_BASE}/${accessToken}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HubSpot token introspection failed (${res.status}): ${text}`);
  }
  return (await res.json()) as HubInfo;
}
