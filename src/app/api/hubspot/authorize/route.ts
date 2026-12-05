import { NextRequest, NextResponse } from "next/server";
import { requireWorkspaceOwner } from "@/lib/auth/require-workspace-owner";
import { createState, setCookieHeader } from "@/lib/hubspot/oauth-state";
import { getHubspotRedirectUri } from "@/lib/hubspot/redirect-uri";
import {
  HUBSPOT_OPTIONAL_SCOPES,
  HUBSPOT_REQUIRED_SCOPES,
} from "@/lib/hubspot/scopes";

const AUTHORIZE_URL = "https://app.hubspot.com/oauth/authorize";

export async function GET(req: NextRequest) {
  const workspaceId = req.nextUrl.searchParams.get("workspaceId");
  if (!workspaceId) {
    return NextResponse.redirect(new URL("/clients?error=missing_workspace", req.url));
  }

  const access = await requireWorkspaceOwner(workspaceId);
  if (!access.ok) {
    if (access.reason === "not_signed_in") {
      return NextResponse.redirect(new URL("/login", req.url));
    }
    return NextResponse.redirect(new URL("/clients?error=forbidden", req.url));
  }

  const redirectUri = getHubspotRedirectUri(req.nextUrl.origin);
  const { cookieValue, nonce } = createState(workspaceId, redirectUri);

  const params = new URLSearchParams({
    client_id: process.env.HUBSPOT_CLIENT_ID!,
    redirect_uri: redirectUri,
    scope: HUBSPOT_REQUIRED_SCOPES.join(" "),
    // Granted only if the Portal supports them (e.g. workflows need Pro/Enterprise).
    optional_scope: HUBSPOT_OPTIONAL_SCOPES.join(" "),
    state: nonce,
  });

  const response = NextResponse.redirect(`${AUTHORIZE_URL}?${params.toString()}`);
  response.headers.append("Set-Cookie", setCookieHeader(cookieValue));
  return response;
}
