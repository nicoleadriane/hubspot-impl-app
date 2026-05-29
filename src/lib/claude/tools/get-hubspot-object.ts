import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError, HUBSPOT_OBJECT_TYPES, isHubspotObjectType, type HubspotObjectType } from "./shared";

// =============================================================================
// Tool #3 — get_hubspot_object
//
// Maps to GET /crm/v3/objects/{type}/{id}. Single-object fetch with optional
// properties and associations. For listing many, use search_hubspot_objects.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "get_hubspot_object",
  description:
    "Busca um objeto único do CRM HubSpot pelo ID. Para listar vários, use search_hubspot_objects. Você pode passar `properties` para escolher campos e `associations` para incluir relações (ex: ['companies', 'deals']).",
  input_schema: {
    type: "object",
    properties: {
      object_type: {
        type: "string",
        enum: ["contacts", "companies", "deals", "tickets"],
      },
      id: { type: "string", description: "ID do objeto no HubSpot." },
      properties: {
        type: "array",
        items: { type: "string" },
        description: "Lista de internal names das propriedades a retornar.",
      },
      associations: {
        type: "array",
        items: { type: "string" },
        description: "Tipos de objetos associados a incluir (ex: 'companies', 'deals').",
      },
    },
    required: ["object_type", "id"],
  },
};

type Input = {
  object_type: HubspotObjectType;
  id: string;
  properties?: string[];
  associations?: string[];
};

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null) return { error: "Input deve ser objeto." };
  const obj = raw as Record<string, unknown>;
  if (!isHubspotObjectType(obj.object_type)) {
    return { error: `object_type inválido. Use um de: ${HUBSPOT_OBJECT_TYPES.join(", ")}.` };
  }
  if (typeof obj.id !== "string" || obj.id.length === 0) {
    return { error: "id é obrigatório (string)." };
  }
  const input: Input = { object_type: obj.object_type, id: obj.id };
  if (Array.isArray(obj.properties) && obj.properties.every((p) => typeof p === "string")) {
    input.properties = obj.properties as string[];
  }
  if (Array.isArray(obj.associations) && obj.associations.every((p) => typeof p === "string")) {
    input.associations = obj.associations as string[];
  }
  return input;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const qs = new URLSearchParams();
  if (parsed.properties && parsed.properties.length > 0) {
    qs.set("properties", parsed.properties.join(","));
  }
  if (parsed.associations && parsed.associations.length > 0) {
    qs.set("associations", parsed.associations.join(","));
  }
  const query = qs.toString();
  const path = `/crm/v3/objects/${parsed.object_type}/${encodeURIComponent(parsed.id)}${query ? `?${query}` : ""}`;

  const result = await hubspotFetch<unknown>({ workspaceId: ctx.workspaceId, hubspotConnectionId: ctx.hubspotConnectionId, path });
  if (!result.ok) {
    return { isError: true, content: explainApiError(result.error) };
  }
  return { isError: false, content: JSON.stringify(result.data) };
}
