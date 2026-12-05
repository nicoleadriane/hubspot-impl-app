import * as readWorkspaceFile from "./read-workspace-file";
import * as searchHubspotObjects from "./search-hubspot-objects";
import * as getHubspotObject from "./get-hubspot-object";
import * as listHubspotProperties from "./list-hubspot-properties";
import * as listHubspotOwners from "./list-hubspot-owners";
import * as searchHubspotLists from "./search-hubspot-lists";
import * as getHubspotList from "./get-hubspot-list";
import * as listHubspotWorkflows from "./list-hubspot-workflows";
import * as getHubspotWorkflow from "./get-hubspot-workflow";
import * as updateClientContext from "./update-client-context";
import * as createHubspotObject from "./create-hubspot-object";
import * as updateHubspotObject from "./update-hubspot-object";
import * as bulkUpsertHubspotObjects from "./bulk-upsert-hubspot-objects";
import * as createHubspotProperty from "./create-hubspot-property";
import * as bulkCreateHubspotProperties from "./bulk-create-hubspot-properties";
import * as createWorkspaceFile from "./create-workspace-file";
import type { Tool, ToolContext } from "./types";

// =============================================================================
// Tool catalog: 9 read + 7 write-capable local tools (see CONTEXT.md and
// policy.ts). The hosted web_search tool is injected by AnthropicProvider.
//
// buildToolCatalog binds the ToolContext as a closure into each tool's
// execute(), so callers (chat loop) just pass tool_use input. Claude never
// sees workspaceId, userId, or claudeMessageId — they're invisible to the
// model side of the contract.
//
// Write tools route through the executor's dry-run/approval handshake; the
// tool's own execute() branches on input.dry_run. See executor.ts and the
// individual write-tool files for details.
// =============================================================================

const SOURCES: Array<{
  definition: Tool["definition"];
  execute: Tool["execute"];
}> = [
  readWorkspaceFile,
  searchHubspotObjects,
  getHubspotObject,
  listHubspotProperties,
  listHubspotOwners,
  searchHubspotLists,
  getHubspotList,
  listHubspotWorkflows,
  getHubspotWorkflow,
  updateClientContext,
  createHubspotObject,
  updateHubspotObject,
  bulkUpsertHubspotObjects,
  createHubspotProperty,
  bulkCreateHubspotProperties,
  createWorkspaceFile,
];

export function buildToolCatalog(ctx: ToolContext): Tool[] {
  return SOURCES.map((source) => ({
    definition: source.definition,
    execute: (input) => source.execute(input, ctx),
  }));
}

// For callers that need just the definitions (e.g., passing to Claude in the
// `tools` param without binding execute). The chat loop uses buildToolCatalog
// for execution and getToolDefinitions for the request payload — same source.
export function getToolDefinitions(): Tool["definition"][] {
  return SOURCES.map((s) => s.definition);
}
