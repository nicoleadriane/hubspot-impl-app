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
import { getMissingHubspotScopes } from "@/lib/hubspot/scopes";
import { recordAuditLog } from "@/lib/claude/audit-log";
import { upsertHubspotConnection } from "@/lib/workspace/upsert-hubspot-connection";

function redirectError(req: NextRequest, code: string) {
  const url = new URL("/clients", req.url);
  url.searchParams.set("error", code);
  const response = NextResponse.redirect(url);
  response.headers.append("Set-Cookie", clearCookieHeader());
  return response;
}

// Reconnect flow ("Reconectar" on a Portal row) returns to the Workspace page
// so the consultant sees the result where they clicked.
function redirectToWorkspace(
  req: NextRequest,
  workspaceId: string,
  param: "hubspot_error" | "hubspot_reconnected",
  value: string,
) {
  const url = new URL(`/workspace/${workspaceId}`, req.url);
  url.searchParams.set(param, value);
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
  const isReconnect = verified.expectedHubId !== null;
  const fail = (code: string) =>
    isReconnect
      ? redirectToWorkspace(req, verified.workspaceId, "hubspot_error", code)
      : redirectError(req, code);

  let tokens;
  try {
    tokens = await exchangeCode(code, verified.redirectUri);
  } catch (err) {
    console.error("HubSpot token exchange failed:", err);
    return fail("invalid_grant");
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
    return fail("invalid_grant");
  }

  const hubId = String(hubInfo.hub_id);
  const missingScopes = getMissingHubspotScopes(hubInfo.scopes.join(" "));
  const auditBase = {
    workspaceId: verified.workspaceId,
    userId: verified.userId,
    toolName: isReconnect ? "hubspot_reconnect" : "hubspot_connect",
  };

  // Reconnect must land on the same Portal the consultant clicked. HubSpot's
  // account chooser can't be pinned to one Portal, so we check after the fact
  // and discard the tokens of a wrong pick (nothing is saved).
  if (isReconnect && hubId !== verified.expectedHubId) {
    await audit(auditBase, {
      input: { expected_hub_id: verified.expectedHubId, hub_id: hubId },
      result: { outcome: "wrong_portal" },
      isError: true,
    });
    return redirectToWorkspace(req, verified.workspaceId, "hubspot_error", "wrong_portal");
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
      hubId,
      hubDomain: hubInfo.hub_domain,
      accountType: accountDetails?.accountType ?? null,
      portalType: accountDetails?.portalType ?? "unknown",
      dataHostingLocation: accountDetails?.dataHostingLocation ?? null,
      uiDomain: accountDetails?.uiDomain ?? null,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
      scopes: hubInfo.scopes.join(" "),
      authorizedByEmail: hubInfo.user ?? null,
      authorizedByHubspotUserId: hubInfo.user_id != null ? String(hubInfo.user_id) : null,
    });
  } catch (err) {
    console.error("Persist HubSpot connection failed:", err);
    return fail("persist_failed");
  }

  // Audit: who (re)connected which Portal and which scopes came back.
  // Never log tokens.
  await audit(auditBase, {
    input: { expected_hub_id: verified.expectedHubId, hub_id: hubId },
    result: {
      outcome: "connected",
      scopes_granted: hubInfo.scopes,
      missing_scopes: missingScopes,
    },
    isError: false,
  });

  if (isReconnect) {
    return redirectToWorkspace(req, verified.workspaceId, "hubspot_reconnected", hubId);
  }

  const successUrl = new URL("/clients", req.url);
  successUrl.searchParams.set("connected", String(hubInfo.hub_id));
  const response = NextResponse.redirect(successUrl);
  response.headers.append("Set-Cookie", clearCookieHeader());
  return response;
}

async function audit(
  base: { workspaceId: string; userId: string | null; toolName: string },
  entry: { input: unknown; result: unknown; isError: boolean },
) {
  // audit_log.user_id is NOT NULL; flows started before this change carry no
  // userId in the state cookie, so they are just not audited.
  if (!base.userId) return;
  await recordAuditLog({
    workspaceId: base.workspaceId,
    userId: base.userId,
    claudeMessageId: null,
    toolName: base.toolName,
    input: entry.input,
    result: entry.result,
    isError: entry.isError,
  });
}
