import assert from "node:assert/strict";
import test from "node:test";
import { getHubspotRedirectUri } from "./redirect-uri.ts";

test("uses the current request origin when configured redirect URI is localhost", () => {
  const previous = process.env.HUBSPOT_REDIRECT_URI;
  process.env.HUBSPOT_REDIRECT_URI = "http://localhost:3000/api/hubspot/callback";

  assert.equal(
    getHubspotRedirectUri("http://localhost:3002"),
    "http://localhost:3002/api/hubspot/callback",
  );

  if (previous === undefined) {
    delete process.env.HUBSPOT_REDIRECT_URI;
  } else {
    process.env.HUBSPOT_REDIRECT_URI = previous;
  }
});

test("keeps non-local configured redirect URI for production", () => {
  const previous = process.env.HUBSPOT_REDIRECT_URI;
  process.env.HUBSPOT_REDIRECT_URI = "https://hubspot-impl-app.vercel.app/api/hubspot/callback";

  assert.equal(
    getHubspotRedirectUri("http://localhost:3002"),
    "https://hubspot-impl-app.vercel.app/api/hubspot/callback",
  );

  if (previous === undefined) {
    delete process.env.HUBSPOT_REDIRECT_URI;
  } else {
    process.env.HUBSPOT_REDIRECT_URI = previous;
  }
});
