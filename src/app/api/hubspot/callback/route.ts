import { NextRequest, NextResponse } from "next/server";
import {
  STATE_COOKIE_NAME,
  clearCookieHeader,
  verifyState,
} from "@/lib/hubspot/oauth-state";
import { exchangeCode } from "@/lib/hubspot/exchange-code";
import {
  getHubspotAccountDetails,
  normalizeHubspotPortalType,
} from "@/lib/hubspot/account-details";
import { getHubInfo } from "@/lib/hubspot/get-hub-info";
import { upsertHubspotConnection } from "@/lib/workspace/upsert-hubspot-connection";

function redirectError(req: NextRequest, code: string) {
  const url = new URL("/clients", req.url);
  url.searchParams.set("error", code);
  const response = NextResponse.redirect(url);
  response.headers.append("Set-Cookie", clearCookieHeader());
  return response;
}

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const hubspotError = params.get("error");

  if (hubspotError === "access_denied") return redirectError(req, "access_denied");
  if (!code || !state) return redirectError(req, "state_mismatch");

  const cookieValue = req.cookies.get(STATE_COOKIE_NAME)?.value;
  if (!cookieValue) return redirectError(req, "state_mismatch");

  const verified = verifyState(cookieValue, state);
  if (!verified) return redirectError(req, "state_mismatch");

  let tokens;
  try {
    tokens = await exchangeCode(code, verified.redirectUri);
  } catch (err) {
    console.error("HubSpot token exchange failed:", err);
    return redirectError(req, "invalid_grant");
  }

  let hubInfo;
  let accountDetails:
    | {
        accountType: string;
        portalType: ReturnType<typeof normalizeHubspotPortalType>;
        dataHostingLocation: string | null;
        uiDomain: string | null;
      }
    | null = null;
  try {
    hubInfo = await getHubInfo(tokens.access_token);
  } catch (err) {
    console.error("HubSpot hub info lookup failed:", err);
    return redirectError(req, "invalid_grant");
  }

  try {
    const details = await getHubspotAccountDetails(tokens.access_token);
    accountDetails = {
      accountType: details.accountType,
      portalType: normalizeHubspotPortalType(details.accountType),
      dataHostingLocation: details.dataHostingLocation,
      uiDomain: details.uiDomain,
    };
  } catch (err) {
    console.error("HubSpot account details lookup failed:", err);
  }

  try {
    await upsertHubspotConnection(verified.workspaceId, {
      hubId: String(hubInfo.hub_id),
      hubDomain: hubInfo.hub_domain,
      accountType: accountDetails?.accountType ?? null,
      portalType: accountDetails?.portalType ?? "unknown",
      dataHostingLocation: accountDetails?.dataHostingLocation ?? null,
      uiDomain: accountDetails?.uiDomain ?? null,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
      scopes: hubInfo.scopes.join(" "),
    });
  } catch (err) {
    console.error("Persist HubSpot connection failed:", err);
    return redirectError(req, "persist_failed");
  }

  const successUrl = new URL("/clients", req.url);
  successUrl.searchParams.set("connected", String(hubInfo.hub_id));
  const response = NextResponse.redirect(successUrl);
  response.headers.append("Set-Cookie", clearCookieHeader());
  return response;
}
