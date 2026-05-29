import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError, isHubspotObjectType, type HubspotObjectType } from "./shared";

// =============================================================================
// Tool — search_hubspot_lists
//
// Maps to POST /crm/v3/lists/search. This lets Claude inspect active/static
// segmentation before suggesting imports, emails, workflows, or cleanup.
// =============================================================================

const OBJECT_TYPE_IDS: Record<HubspotObjectType, string> = {
  contacts: "0-1",
  companies: "0-2",
  deals: "0-3",
  tickets: "0-5",
};

const PROCESSING_TYPES = ["MANUAL", "DYNAMIC", "SNAPSHOT"] as const;
type ProcessingType = (typeof PROCESSING_TYPES)[number];

export const definition: Tool["definition"] = {
  name: "search_hubspot_lists",
  description:
    "Busca listas no HubSpot CRM Lists. Use para encontrar segmentos/listas por nome, tipo de objeto ou tipo de processamento antes de analisar membros, workflows ou campanhas. Default retorna até 50 listas.",
  input_schema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Texto para buscar no nome da lista. Opcional.",
      },
      object_type: {
        type: "string",
        enum: ["contacts", "companies", "deals", "tickets"],
        description: "Filtro amigável de objeto. Converte para objectTypeId do HubSpot.",
      },
      object_type_id: {
        type: "string",
        description:
          "Filtro avançado HubSpot objectTypeId, ex: 0-1 contatos, 0-2 empresas. Use só se object_type não bastar.",
      },
      processing_type: {
        type: "string",
        enum: ["MANUAL", "DYNAMIC", "SNAPSHOT"],
        description: "Tipo da lista: MANUAL estática, DYNAMIC ativa, SNAPSHOT.",
      },
      count: {
        type: "integer",
        minimum: 1,
        maximum: 500,
        description: "Quantidade por página. Default 50.",
      },
      offset: {
        type: "integer",
        minimum: 0,
        description: "Offset de paginação retornado pela API.",
      },
    },
  },
};

type Input = {
  query?: string;
  object_type?: HubspotObjectType;
  object_type_id?: string;
  processing_type?: ProcessingType;
  count?: number;
  offset?: number;
};

function parseInput(raw: unknown): Input | { error: string } {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "Input deve ser objeto." };

  const obj = raw as Record<string, unknown>;
  const input: Input = {};
  if (typeof obj.query === "string" && obj.query.trim()) input.query = obj.query.trim();
  if (isHubspotObjectType(obj.object_type)) input.object_type = obj.object_type;
  if (typeof obj.object_type_id === "string" && obj.object_type_id.trim()) {
    input.object_type_id = obj.object_type_id.trim();
  }
  if (
    typeof obj.processing_type === "string" &&
    (PROCESSING_TYPES as readonly string[]).includes(obj.processing_type)
  ) {
    input.processing_type = obj.processing_type as ProcessingType;
  }
  if (typeof obj.count === "number" && Number.isInteger(obj.count) && obj.count >= 1 && obj.count <= 500) {
    input.count = obj.count;
  }
  if (typeof obj.offset === "number" && Number.isInteger(obj.offset) && obj.offset >= 0) {
    input.offset = obj.offset;
  }
  return input;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const body: Record<string, unknown> = {
    count: parsed.count ?? 50,
  };
  if (parsed.query) body.query = parsed.query;
  if (parsed.offset !== undefined) body.offset = parsed.offset;
  if (parsed.processing_type) body.processingTypes = [parsed.processing_type];
  if (parsed.object_type_id) {
    body.objectTypeId = parsed.object_type_id;
  } else if (parsed.object_type) {
    body.objectTypeId = OBJECT_TYPE_IDS[parsed.object_type];
  }

  const result = await hubspotFetch<unknown>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: "/crm/v3/lists/search",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };
  return { isError: false, content: JSON.stringify(result.data) };
}
