import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError } from "./shared";

// =============================================================================
// Tool — get_hubspot_list
//
// Maps to GET /crm/v3/lists/{listId}. Include filters when Claude needs to
// understand list logic before recommending import, workflow, or email steps.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "get_hubspot_list",
  description:
    "Busca detalhes de uma lista HubSpot pelo list_id, com opção de incluir filtros/regras. Use depois de search_hubspot_lists quando precisar entender a lógica de segmentação.",
  input_schema: {
    type: "object",
    properties: {
      list_id: {
        type: "string",
        description: "ID da lista no HubSpot.",
      },
      include_filters: {
        type: "boolean",
        description: "Se true, inclui a definição/filtros da lista quando disponível.",
      },
    },
    required: ["list_id"],
  },
};

type Input = {
  list_id: string;
  include_filters?: boolean;
};

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { error: "Input deve ser objeto." };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.list_id !== "string" || !obj.list_id.trim()) {
    return { error: "list_id é obrigatório." };
  }
  const input: Input = { list_id: obj.list_id.trim() };
  if (typeof obj.include_filters === "boolean") input.include_filters = obj.include_filters;
  return input;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const qs = new URLSearchParams();
  if (parsed.include_filters !== undefined) {
    qs.set("includeFilters", String(parsed.include_filters));
  }
  const query = qs.toString();

  const result = await hubspotFetch<unknown>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/crm/v3/lists/${encodeURIComponent(parsed.list_id)}${query ? `?${query}` : ""}`,
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };
  return { isError: false, content: JSON.stringify(result.data) };
}
