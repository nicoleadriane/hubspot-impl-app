import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError } from "./shared";

// =============================================================================
// Tool — get_hubspot_workflow
//
// Maps to GET /automation/v4/flows/{flowId}. Read-only detail fetch for
// workflow audits and implementation debugging.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "get_hubspot_workflow",
  description:
    "Busca detalhes de um workflow HubSpot pelo flow_id. Use depois de list_hubspot_workflows para auditar gatilhos, ações, status e configuração.",
  input_schema: {
    type: "object",
    properties: {
      flow_id: {
        type: "string",
        description: "ID do workflow/flow no HubSpot.",
      },
    },
    required: ["flow_id"],
  },
};

type Input = { flow_id: string };

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { error: "Input deve ser objeto." };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.flow_id !== "string" || !obj.flow_id.trim()) {
    return { error: "flow_id é obrigatório." };
  }
  return { flow_id: obj.flow_id.trim() };
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const result = await hubspotFetch<unknown>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/automation/v4/flows/${encodeURIComponent(parsed.flow_id)}`,
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };
  return { isError: false, content: JSON.stringify(result.data) };
}
