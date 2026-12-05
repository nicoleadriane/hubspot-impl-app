import assert from "node:assert/strict";
import test from "node:test";
import {
  HUBSPOT_OPTIONAL_SCOPES,
  HUBSPOT_REQUIRED_SCOPES,
  getMissingHubspotScopes,
} from "./scopes.ts";

test("connection with every required scope needs nothing", () => {
  assert.deepEqual(getMissingHubspotScopes(HUBSPOT_REQUIRED_SCOPES.join(" ")), []);
});

test("connection made before crm.lists.write and granular tickets is flagged", () => {
  const old = HUBSPOT_REQUIRED_SCOPES.filter(
    (s) => s !== "crm.lists.write" && !s.includes("tickets"),
  );
  const missing = getMissingHubspotScopes([...old, "tickets"].join(" "));
  assert.ok(missing.includes("crm.lists.write"));
  assert.ok(missing.includes("crm.objects.tickets.read"));
});

test("empty or null scopes means everything required is missing", () => {
  assert.equal(getMissingHubspotScopes(null).length, HUBSPOT_REQUIRED_SCOPES.length);
  assert.equal(getMissingHubspotScopes("").length, HUBSPOT_REQUIRED_SCOPES.length);
});

test("legacy automation scope without workflows.all.* flags the optional scopes", () => {
  const scopes = [...HUBSPOT_REQUIRED_SCOPES, "automation"].join(" ");
  assert.deepEqual(getMissingHubspotScopes(scopes), [...HUBSPOT_OPTIONAL_SCOPES]);
});

test("Starter portal without workflow access is not nagged about optional scopes", () => {
  assert.deepEqual(getMissingHubspotScopes(HUBSPOT_REQUIRED_SCOPES.join(" ")), []);
  const withNew = [...HUBSPOT_REQUIRED_SCOPES, "automation", "workflows.all.read"].join(" ");
  assert.deepEqual(getMissingHubspotScopes(withNew), []);
});
