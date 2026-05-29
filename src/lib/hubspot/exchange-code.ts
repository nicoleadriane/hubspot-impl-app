// Exchanges an OAuth authorization code for access + refresh tokens.
// HubSpot OAuth v3 — POST https://api.hubapi.com/oauth/v3/token

const TOKEN_URL = "https://api.hubapi.com/oauth/v3/token";

export type HubspotTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: "bearer";
};

export async function exchangeCode(
  code: string,
  redirectUri = process.env.HUBSPOT_REDIRECT_URI,
): Promise<HubspotTokenResponse> {
  if (!redirectUri) {
    throw new Error("HubSpot redirect URI is not configured.");
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: process.env.HUBSPOT_CLIENT_ID!,
    client_secret: process.env.HUBSPOT_CLIENT_SECRET!,
    redirect_uri: redirectUri,
    code,
  });

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HubSpot token exchange failed (${res.status}): ${text}`);
  }

  return (await res.json()) as HubspotTokenResponse;
}
