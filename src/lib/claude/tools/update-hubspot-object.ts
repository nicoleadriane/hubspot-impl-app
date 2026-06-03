import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError, HUBSPOT_OBJECT_TYPES, isHubspotObjectType, type HubspotObjectType } from "./shared";

// =============================================================================
// Tool #7 — update_hubspot_object (write)
//
// Updates one existing object by id with a properties patch. Dry-run/approval
// handshake handled by the executor identically to create_hubspot_object.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "update_hubspot_object",
  description:
    "Atualiza propriedades de um objeto existente no CRM HubSpot. Primeira chamada sem dry_run (ou true) → preview. A execução real acontece quando o usuário clica no botão Aprovar no card da tool.",
  input_schema: {
    type: "object",
    properties: {
      object_type: {
        type: "string",
        enum: ["contacts", "companies", "deals", "tickets"],
      },
      id: { type: "string", description: "ID do objeto no HubSpot." },
      properties: {
        type: "object",
        description: "Propriedades a atualizar (apenas as que mudam).",
        additionalProperties: true,
      },
      dry_run: { type: "boolean" },
    },
    required: ["object_type", "id", "properties"],
  },
};

type Input = {
  object_type: HubspotObjectType;
  id: string;
  properties: Record<string, unknown>;
  dry_run?: boolean;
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
  if (typeof obj.properties !== "object" || obj.properties === null || Array.isArray(obj.properties)) {
    return { error: "properties é obrigatório (objeto com pares internal_name: valor)." };
  }
  if (Object.keys(obj.properties).length === 0) {
    return { error: "properties não pode ser vazio." };
  }
  const out: Input = {
    object_type: obj.object_type,
    id: obj.id,
    properties: obj.properties as Record<string, unknown>,
  };
  if (typeof obj.dry_run === "boolean") out.dry_run = obj.dry_run;
  return out;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  if (parsed.dry_run !== false) {
    return { isError: false, content: renderPreview(parsed) };
  }

  const result = await hubspotFetch<{ id: string; properties: Record<string, string> }>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/crm/v3/objects/${parsed.object_type}/${encodeURIComponent(parsed.id)}`,
    init: {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ properties: parsed.properties }),
    },
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };

  return {
    isError: false,
    content: `Atualizado com sucesso: ${parsed.object_type} id=${parsed.id}\n\n${JSON.stringify(result.data, null, 2)}`,
  };
}

function renderPreview(input: Input): string {
  const propsTable = Object.entries(input.properties)
    .map(([k, v]) => `| \`${k}\` | ${formatValue(v)} |`)
    .join("\n");
  return `[Pré-visualização — nada foi gravado ainda]

Vou atualizar o ${input.object_type.slice(0, -1)} \`id=${input.id}\` com:

| Propriedade | Novo valor |
|---|---|
${propsTable}

Use o botão **Aprovar** no card desta tool para executar.`;
}

function formatValue(v: unknown): string {
  if (v == null) return "(vazio)";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}
