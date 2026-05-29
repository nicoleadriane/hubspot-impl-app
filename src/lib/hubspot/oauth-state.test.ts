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
  });

  if (previous === undefined) {
    delete process.env.OAUTH_STATE_SECRET;
  } else {
    process.env.OAUTH_STATE_SECRET = previous;
  }
});
