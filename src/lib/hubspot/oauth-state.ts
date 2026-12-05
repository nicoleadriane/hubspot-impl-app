import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Signed cookie carrying the workspace id + CSRF nonce between /authorize and /callback.
// Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256(payloadB64, OAUTH_STATE_SECRET))
// Payload: { workspaceId, nonce, redirectUri, exp, expectedHubId?, userId? }
//   expectedHubId — set by the "Reconectar" button: the callback refuses to
//                   save a different Portal than the one being reconnected.
//   userId        — who started the flow (already checked as Workspace Owner
//                   in /authorize); used for the audit log in /callback.

const COOKIE_TTL_SECONDS = 600;
export const STATE_COOKIE_NAME = "hs_oauth_state";

type StatePayload = {
  workspaceId: string;
  nonce: string;
  redirectUri: string;
  exp: number;
  expectedHubId?: string;
  userId?: string;
};

export type VerifiedState = {
  workspaceId: string;
  redirectUri: string;
  expectedHubId: string | null;
  userId: string | null;
};

function getSecret(): Buffer {
  const raw = process.env.OAUTH_STATE_SECRET;
  if (!raw) {
    throw new Error(
      "OAUTH_STATE_SECRET is not set. Generate one with `openssl rand -base64 32` and add to .env.local.",
    );
  }
  return Buffer.from(raw, "base64");
}

function sign(payloadB64: string): string {
  return createHmac("sha256", getSecret()).update(payloadB64).digest("base64url");
}

export function createState(
  workspaceId: string,
  redirectUri: string,
  options: { expectedHubId?: string | null; userId?: string | null } = {},
): { cookieValue: string; nonce: string } {
  const nonce = randomBytes(16).toString("base64url");
  const payload: StatePayload = {
    workspaceId,
    nonce,
    redirectUri,
    exp: Math.floor(Date.now() / 1000) + COOKIE_TTL_SECONDS,
    ...(options.expectedHubId ? { expectedHubId: options.expectedHubId } : {}),
    ...(options.userId ? { userId: options.userId } : {}),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { cookieValue: `${payloadB64}.${sign(payloadB64)}`, nonce };
}

export function verifyState(
  cookieValue: string,
  expectedNonce: string,
): VerifiedState | null {
  const [payloadB64, sig] = cookieValue.split(".");
  if (!payloadB64 || !sig) return null;

  const expectedSig = sign(payloadB64);
  const sigBuf = Buffer.from(sig, "base64url");
  const expectedBuf = Buffer.from(expectedSig, "base64url");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expectedBuf)) return null;

  let payload: StatePayload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (payload.exp < Math.floor(Date.now() / 1000)) return null;

  const nonceBuf = Buffer.from(payload.nonce);
  const expectedNonceBuf = Buffer.from(expectedNonce);
  if (nonceBuf.length !== expectedNonceBuf.length) return null;
  if (!timingSafeEqual(nonceBuf, expectedNonceBuf)) return null;

  if (!payload.redirectUri) return null;

  return {
    workspaceId: payload.workspaceId,
    redirectUri: payload.redirectUri,
    expectedHubId: payload.expectedHubId ?? null,
    userId: payload.userId ?? null,
  };
}

function secureAttr(): string {
  return process.env.NODE_ENV === "production" ? "Secure; " : "";
}

export function setCookieHeader(value: string): string {
  return `${STATE_COOKIE_NAME}=${value}; HttpOnly; ${secureAttr()}SameSite=Lax; Path=/api/hubspot; Max-Age=${COOKIE_TTL_SECONDS}`;
}

export function clearCookieHeader(): string {
  return `${STATE_COOKIE_NAME}=; HttpOnly; ${secureAttr()}SameSite=Lax; Path=/api/hubspot; Max-Age=0`;
}
