import assert from "node:assert/strict";
import test from "node:test";
import { createState, verifyState } from "./oauth-state.ts";

test("round-trips workspace id and redirect URI through signed OAuth state", () => {
  const previous = process.env.OAUTH_STATE_SECRET;
  process.env.OAUTH_STATE_SECRET = Buffer.from("test-oauth-state-secret-32-bytes").toString(
    "base64",
  );

  const { cookieValue, nonce } = createState(
    "workspace-123",
    "http://localhost:3002/api/hubspot/callback",
  );

  assert.deepEqual(verifyState(cookieValue, nonce), {
    workspaceId: "workspace-123",
    redirectUri: "http://localhost:3002/api/hubspot/callback",
    expectedHubId: null,
    userId: null,
  });

  if (previous === undefined) {
    delete process.env.OAUTH_STATE_SECRET;
  } else {
    process.env.OAUTH_STATE_SECRET = previous;
  }
});

test("carries the expected Portal and user for a reconnect", () => {
  const previous = process.env.OAUTH_STATE_SECRET;
  process.env.OAUTH_STATE_SECRET = Buffer.from("test-oauth-state-secret-32-bytes").toString(
    "base64",
  );

  const { cookieValue, nonce } = createState(
    "workspace-123",
    "http://localhost:3002/api/hubspot/callback",
    { expectedHubId: "24158721", userId: "user_abc" },
  );

  assert.deepEqual(verifyState(cookieValue, nonce), {
    workspaceId: "workspace-123",
    redirectUri: "http://localhost:3002/api/hubspot/callback",
    expectedHubId: "24158721",
    userId: "user_abc",
  });

  // Tampering with the payload (e.g. swapping the expected Portal) breaks the signature.
  const [, sig] = cookieValue.split(".");
  const forged = Buffer.from(
    JSON.stringify({
      workspaceId: "workspace-123",
      nonce,
      redirectUri: "http://localhost:3002/api/hubspot/callback",
      exp: Math.floor(Date.now() / 1000) + 600,
      expectedHubId: "999",
    }),
  ).toString("base64url");
  assert.equal(verifyState(`${forged}.${sig}`, nonce), null);

  if (previous === undefined) {
    delete process.env.OAUTH_STATE_SECRET;
  } else {
    process.env.OAUTH_STATE_SECRET = previous;
  }
});
