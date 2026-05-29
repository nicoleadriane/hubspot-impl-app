import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError, HUBSPOT_OBJECT_TYPES, isHubspotObjectType, type HubspotObjectType } from "./shared";

// =============================================================================
// Tool #4 — list_hubspot_properties
//
// Maps to GET /crm/v3/properties/{type}. Schema introspection: returns every
// property (native + customized) with internal name, label, type, fieldType,
// options (for enums), etc. The persona rule 3 instructs Claude to call this
// before assuming property names exist.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "list_hubspot_properties",
  description:
    "Lista todas as propriedades de um tipo de objeto HubSpot (contatos, empresas, negócios ou tickets), nativas e customizadas. Use antes de tentar usar uma propriedade que você não tem certeza que existe — propriedades customizadas variam por portal.",
  input_schema: {
    type: "object",
    properties: {
      object_type: {
        type: "string",
        enum: ["contacts", "companies", "deals", "tickets"],
      },
    },
    required: ["object_type"],
  },
};

type Input = { object_type: HubspotObjectType };

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null) return { error: "Input deve ser objeto." };
  const obj = raw as Record<string, unknown>;
  if (!isHubspotObjectType(obj.object_type)) {
    return { error: `object_type inválido. Use um de: ${HUBSPOT_OBJECT_TYPES.join(", ")}.` };
  }
  return { object_type: obj.object_type };
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const result = await hubspotFetch<unknown>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/crm/v3/properties/${parsed.object_type}`,
  });
  if (!result.ok) {
    return { isError: true, content: explainApiError(result.error) };
  }
  return { isError: false, content: JSON.stringify(result.data) };
}
