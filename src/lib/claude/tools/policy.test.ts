import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  getToolPolicy,
  requiresHubspotConnection,
  routesThroughWriteGate,
  scopeApprovalToHubspotConnection,
} from "./policy.ts";

const TOOL_DIR = dirname(fileURLToPath(import.meta.url));
const NON_TOOL_FILES = new Set([
  "index.ts",
  "executor.ts",
  "policy.ts",
  "policy.test.ts",
  "shared.ts",
  "types.ts",
]);

test("declares policy for every local tool definition", () => {
  const toolNames = readdirSync(TOOL_DIR)
    .filter((file) => file.endsWith(".ts") && !NON_TOOL_FILES.has(file))
    .map((file) => {
      const source = readFileSync(join(TOOL_DIR, file), "utf-8");
      const match = source.match(/name:\s*"([^"]+)"/);
      assert.ok(match, `${file} should declare definition.name`);
      return match[1];
    });

  assert.deepEqual(
    toolNames.filter((name) => !getToolPolicy(name)),
    [],
  );
});

test("enforces HubSpot write policies through portal-scoped approval gate", () => {
  for (const toolName of [
    "create_hubspot_object",
    "update_hubspot_object",
    "bulk_upsert_hubspot_objects",
    "create_hubspot_property",
    "bulk_create_hubspot_properties",
  ]) {
    const policy = getToolPolicy(toolName);
    assert.ok(policy, `${toolName} should have policy`);
    assert.equal(policy.writesHubspot, true);
    assert.equal(requiresHubspotConnection(toolName), true);
    assert.equal(routesThroughWriteGate(toolName), true);
    assert.equal(scopeApprovalToHubspotConnection(toolName), true);
    assert.notEqual(policy.approval, "none");
  }
});

test("keeps local file creation direct and client context reviewed", () => {
  assert.equal(routesThroughWriteGate("create_workspace_file"), false);
  assert.equal(getToolPolicy("create_workspace_file")?.approval, "none");

  assert.equal(routesThroughWriteGate("update_client_context"), true);
  assert.equal(scopeApprovalToHubspotConnection("update_client_context"), false);
  assert.equal(getToolPolicy("update_client_context")?.approval, "review");
});

test("declares hosted web search as external read without approval", () => {
  const policy = getToolPolicy("web_search");
  assert.ok(policy);
  assert.equal(policy.target, "external_web");
  assert.equal(policy.actionType, "external_read");
  assert.equal(policy.approval, "none");
});
