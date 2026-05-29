import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError, HUBSPOT_OBJECT_TYPES, isHubspotObjectType, type HubspotObjectType } from "./shared";

// =============================================================================
// Tool #6 — create_hubspot_object (write)
//
// Behaviour per the executor's write-tool path:
//   - The executor FORCES dry_run=true on the first attempt regardless of
//     what Claude sent. The forced dry-run returns a preview here.
//   - The user approves via a natural-language message ("Aprovado, prossiga.").
//   - Claude reemits the tool_use with dry_run=false. The executor verifies
//     a matching pending_write_approvals row exists and only then routes
//     here with dry_run=false to perform the real call.
//
// On the wire, both dry_run=true and the real call land in this execute()
// — the branch is on the (already-validated) dry_run flag.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "create_hubspot_object",
  description:
    "Cria um novo objeto no CRM HubSpot (contato, empresa, negócio ou ticket). Sempre dispare primeiro sem dry_run (ou com dry_run: true) — o servidor força uma pré-visualização. Após aprovação explícita do usuário ('Aprovado, prossiga.'), reemita com dry_run: false. Associações opcionais (ex: amarrar contato a empresa).",
  input_schema: {
    type: "object",
    properties: {
      object_type: {
        type: "string",
        enum: ["contacts", "companies", "deals", "tickets"],
      },
      properties: {
        type: "object",
        description: "Mapa de internal name → valor das propriedades a setar.",
        additionalProperties: true,
      },
      associations: {
        type: "array",
        description:
          "Associações a criar junto. Cada item tem `to.id` e `types[0].associationTypeId` (lookup via list_hubspot_properties ou docs).",
        items: { type: "object", additionalProperties: true },
      },
      dry_run: {
        type: "boolean",
        description: "Use ausente ou true no primeiro disparo. Servidor força.",
      },
    },
    required: ["object_type", "properties"],
  },
};

type Input = {
  object_type: HubspotObjectType;
  properties: Record<string, unknown>;
  associations?: unknown[];
  dry_run?: boolean;
};

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null) return { error: "Input deve ser objeto." };
  const obj = raw as Record<string, unknown>;
  if (!isHubspotObjectType(obj.object_type)) {
    return { error: `object_type inválido. Use um de: ${HUBSPOT_OBJECT_TYPES.join(", ")}.` };
  }
  if (typeof obj.properties !== "object" || obj.properties === null || Array.isArray(obj.properties)) {
    return { error: "properties é obrigatório (objeto com pares internal_name: valor)." };
  }
  if (Object.keys(obj.properties).length === 0) {
    return { error: "properties não pode ser vazio." };
  }
  const out: Input = {
    object_type: obj.object_type,
    properties: obj.properties as Record<string, unknown>,
  };
  if (Array.isArray(obj.associations)) out.associations = obj.associations;
  if (typeof obj.dry_run === "boolean") out.dry_run = obj.dry_run;
  return out;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  if (parsed.dry_run !== false) {
    return { isError: false, content: renderPreview(parsed) };
  }

  const body: Record<string, unknown> = { properties: parsed.properties };
  if (parsed.associations && parsed.associations.length > 0) body.associations = parsed.associations;

  const result = await hubspotFetch<{ id: string; properties: Record<string, string> }>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/crm/v3/objects/${parsed.object_type}`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };

  return {
    isError: false,
    content: `Criado com sucesso: ${parsed.object_type} id=${result.data.id}\n\n${JSON.stringify(result.data, null, 2)}`,
  };
}

function renderPreview(input: Input): string {
  const propsTable = Object.entries(input.properties)
    .map(([k, v]) => `| \`${k}\` | ${formatValue(v)} |`)
    .join("\n");
  const associationsLine =
    input.associations && input.associations.length > 0
      ? `\nAssociações: ${input.associations.length} a criar.`
      : "";
  return `[Pré-visualização — nada foi gravado ainda]

Vou criar 1 ${input.object_type.slice(0, -1)} (\`${input.object_type}\`) com as seguintes propriedades:

| Propriedade | Valor |
|---|---|
${propsTable}${associationsLine}

Confirma? Responda "Aprovado, prossiga." para executar.`;
}

function formatValue(v: unknown): string {
  if (v == null) return "(vazio)";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}
