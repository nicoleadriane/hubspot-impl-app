import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  HUBSPOT_OPTIONAL_SCOPES,
  HUBSPOT_REQUIRED_SCOPES,
} from "./scopes.ts";

const hsmeta = JSON.parse(
  readFileSync(
    new URL("../../../hubspot/implementation-app/src/app/app-hsmeta.json", import.meta.url),
    "utf8",
  ),
);
const auth = hsmeta.config.auth;
const sorted = (xs: readonly string[]) => [...xs].sort();

test("required scopes match app-hsmeta.json", () => {
  assert.deepEqual(sorted(HUBSPOT_REQUIRED_SCOPES), sorted(auth.requiredScopes));
});

test("optional scopes match app-hsmeta.json", () => {
  assert.deepEqual(sorted(HUBSPOT_OPTIONAL_SCOPES), sorted(auth.optionalScopes ?? []));
});

test("no scope is both required and optional, and no duplicates", () => {
  const all = [...HUBSPOT_REQUIRED_SCOPES, ...HUBSPOT_OPTIONAL_SCOPES];
  assert.equal(new Set(all).size, all.length);
});
