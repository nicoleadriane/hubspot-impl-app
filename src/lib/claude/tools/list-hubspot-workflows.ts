import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError } from "./shared";

// =============================================================================
// Tool — list_hubspot_workflows
//
// Maps to GET /automation/v4/flows. Read-only workflow discovery for audits
// and implementation debugging. Detailed inspection lives in get_hubspot_workflow.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "list_hubspot_workflows",
  description:
    "Lista workflows/automações do HubSpot. Use para descobrir workflows existentes por nome, status, ID e contexto antes de abrir detalhes com get_hubspot_workflow.",
  input_schema: {
    type: "object",
    properties: {
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        description:
          "Limite local de itens no resultado quando a API retornar muitos workflows. Default 50.",
      },
    },
  },
};

type Input = { limit?: number };

function parseInput(raw: unknown): Input | { error: string } {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "Input deve ser objeto." };
  const obj = raw as Record<string, unknown>;
  if (typeof obj.limit === "number" && Number.isInteger(obj.limit) && obj.limit >= 1 && obj.limit <= 100) {
    return { limit: obj.limit };
  }
  return {};
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const result = await hubspotFetch<unknown>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: "/automation/v4/flows",
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };
  return { isError: false, content: JSON.stringify(applyLocalLimit(result.data, parsed.limit ?? 50)) };
}

function applyLocalLimit(data: unknown, limit: number): unknown {
  if (!isObj(data) || !Array.isArray(data.results)) return data;
  return {
    ...data,
    results: data.results.slice(0, limit),
    _local_note:
      data.results.length > limit
        ? `Resultado limitado localmente a ${limit} de ${data.results.length} workflows. Refine pelo nome ou use get_hubspot_workflow pelo ID.`
        : undefined,
  };
}

function isObj(value: unknown): value is { results?: unknown[]; [key: string]: unknown } {
  return typeof value === "object" && value !== null;
}
