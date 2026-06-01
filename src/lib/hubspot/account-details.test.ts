import assert from "node:assert/strict";
import test from "node:test";
import { normalizeHubspotPortalType } from "./account-details.ts";

test("normalizes HubSpot account types into product portal types", () => {
  assert.equal(normalizeHubspotPortalType("STANDARD"), "production");
  assert.equal(normalizeHubspotPortalType("SANDBOX"), "sandbox");
  assert.equal(normalizeHubspotPortalType("DEVELOPER_TEST"), "developer_test");
  assert.equal(normalizeHubspotPortalType("APP_DEVELOPER"), "app_developer");
  assert.equal(normalizeHubspotPortalType("SOMETHING_ELSE"), "unknown");
  assert.equal(normalizeHubspotPortalType(null), "unknown");
});
