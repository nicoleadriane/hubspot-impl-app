import * as readWorkspaceContextFile from "./read-workspace-context-file";
import * as searchHubspotObjects from "./search-hubspot-objects";
import * as getHubspotObject from "./get-hubspot-object";
import * as listHubspotProperties from "./list-hubspot-properties";
import * as updateClientContext from "./update-client-context";
import type { Tool, ToolContext } from "./types";

// =============================================================================
// Tool catalog (PR 3: 5 read-side tools). Write tools (create_/update_/
// bulk_upsert_hubspot_objects) ship in PR 7.
//
// buildToolCatalog binds the ToolContext as a closure into each tool's
// execute(), so callers (chat loop) just pass tool_use input. Claude never
// sees workspaceId, userId, or claudeMessageId — they're invisible to the
// model side of the contract.
// =============================================================================

const SOURCES: Array<{
  definition: Tool["definition"];
  execute: Tool["execute"];
}> = [
  readWorkspaceContextFile,
  searchHubspotObjects,
  getHubspotObject,
  listHubspotProperties,
  updateClientContext,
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
