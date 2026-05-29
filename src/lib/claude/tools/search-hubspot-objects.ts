import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError, HUBSPOT_OBJECT_TYPES, isHubspotObjectType, type HubspotObjectType } from "./shared";

// =============================================================================
// Tool #2 — search_hubspot_objects
//
// Maps to POST /crm/v3/objects/{type}/search. Filters/sorts are described in
// natural language via the `query` field (HubSpot's free-text search), and
// returned properties are explicit so Claude can request exactly what it
// needs. Pagination via `after` cursor — Claude paginates explicitly.
//
// Generic across contacts/companies/deals/tickets per plan D4b.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "search_hubspot_objects",
  description:
    "Busca objetos do CRM HubSpot (contatos, empresas, negócios ou tickets) com filtros. Use `query` para busca de texto livre (ex: email ou nome) e `properties` para escolher quais campos vêm na resposta. Limit default é 25, máximo 100 por chamada. Pagine via `after` quando precisar de mais resultados.",
  input_schema: {
    type: "object",
    properties: {
      object_type: {
        type: "string",
        enum: ["contacts", "companies", "deals", "tickets"],
        description: "Tipo de objeto a buscar.",
      },
      query: {
        type: "string",
        description: "Busca livre por texto (ex: 'acme.com' ou 'João'). Opcional.",
      },
      properties: {
        type: "array",
        items: { type: "string" },
        description:
          "Lista de internal names das propriedades a retornar. Se omitido, HubSpot retorna um conjunto default por tipo.",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        description: "Número de resultados (default 25, max 100).",
      },
      after: {
        type: "string",
        description: "Cursor de paginação retornado em chamadas anteriores.",
      },
    },
    required: ["object_type"],
  },
};

type Input = {
  object_type: HubspotObjectType;
  query?: string;
  properties?: string[];
  limit?: number;
  after?: string;
};

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null) {
    return { error: "Input deve ser objeto." };
  }
  const obj = raw as Record<string, unknown>;
  if (!isHubspotObjectType(obj.object_type)) {
    return { error: `object_type inválido. Use um de: ${HUBSPOT_OBJECT_TYPES.join(", ")}.` };
  }
  const input: Input = { object_type: obj.object_type };
  if (typeof obj.query === "string") input.query = obj.query;
  if (Array.isArray(obj.properties) && obj.properties.every((p) => typeof p === "string")) {
    input.properties = obj.properties as string[];
  }
  if (typeof obj.limit === "number" && Number.isInteger(obj.limit) && obj.limit >= 1 && obj.limit <= 100) {
    input.limit = obj.limit;
  }
  if (typeof obj.after === "string") input.after = obj.after;
  return input;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const body: Record<string, unknown> = {
    limit: parsed.limit ?? 25,
  };
  if (parsed.query) body.query = parsed.query;
  if (parsed.properties && parsed.properties.length > 0) body.properties = parsed.properties;
  if (parsed.after) body.after = parsed.after;

  const result = await hubspotFetch<unknown>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/crm/v3/objects/${parsed.object_type}/search`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  });

  if (!result.ok) {
    return { isError: true, content: explainApiError(result.error) };
  }

  return { isError: false, content: JSON.stringify(result.data) };
}
