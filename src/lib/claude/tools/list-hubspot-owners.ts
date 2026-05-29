import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError } from "./shared";

// =============================================================================
// Tool — list_hubspot_owners
//
// Maps to GET /crm/v3/owners. Owners are read-only in HubSpot and are needed
// whenever Claude has to interpret or assign owner fields on CRM records.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "list_hubspot_owners",
  description:
    "Lista owners/usuários disponíveis no HubSpot. Use para descobrir o owner ID correto antes de interpretar ou preencher propriedades como hubspot_owner_id. Pode incluir owners arquivados.",
  input_schema: {
    type: "object",
    properties: {
      archived: {
        type: "boolean",
        description: "Se true, inclui owners arquivados/desativados. Default false.",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 500,
        description: "Quantidade de owners por página. Default 100.",
      },
      after: {
        type: "string",
        description: "Cursor de paginação retornado em chamadas anteriores.",
      },
    },
  },
};

type Input = {
  archived?: boolean;
  limit?: number;
  after?: string;
};

function parseInput(raw: unknown): Input | { error: string } {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "Input deve ser objeto." };

  const obj = raw as Record<string, unknown>;
  const input: Input = {};
  if (typeof obj.archived === "boolean") input.archived = obj.archived;
  if (typeof obj.limit === "number" && Number.isInteger(obj.limit) && obj.limit >= 1 && obj.limit <= 500) {
    input.limit = obj.limit;
  }
  if (typeof obj.after === "string" && obj.after.trim()) input.after = obj.after.trim();
  return input;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const qs = new URLSearchParams();
  qs.set("limit", String(parsed.limit ?? 100));
  if (parsed.archived !== undefined) qs.set("archived", String(parsed.archived));
  if (parsed.after) qs.set("after", parsed.after);

  const result = await hubspotFetch<unknown>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/crm/v3/owners?${qs.toString()}`,
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };
  return { isError: false, content: JSON.stringify(result.data) };
}
