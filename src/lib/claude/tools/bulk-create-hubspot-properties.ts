import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import {
  explainApiError,
  HUBSPOT_OBJECT_TYPES,
  isHubspotObjectType,
  type HubspotObjectType,
} from "./shared";

// =============================================================================
// Tool — bulk_create_hubspot_properties (write)
//
// Creates up to 50 custom properties on the same CRM object type in one call.
// Uses POST /crm/v3/properties/{objectType}/batch/create. Same write-tool
// machinery as create_hubspot_property — dry-run forced, hash-locked approval.
//
// Why a batch sibling: CSV-import workflows typically need to land 5-15
// properties together before the upsert can start. Calling the single-prop
// tool 15 times = 15 approval rounds, which is unworkable. The batch tool
// shows one consolidated preview and one approval.
// =============================================================================

const PROPERTY_TYPES = ["string", "number", "date", "datetime", "enumeration", "bool"] as const;
type PropertyType = (typeof PROPERTY_TYPES)[number];

const MAX_PROPERTIES_PER_CALL = 50;

export const definition: Tool["definition"] = {
  name: "bulk_create_hubspot_properties",
  description:
    "Cria múltiplas propriedades customizadas no mesmo tipo de objeto CRM em uma chamada (até 50). Endpoint: POST /crm/v3/properties/{object_type}/batch/create. Sempre dispare primeiro sem dry_run — o servidor força pré-visualização. A execução real acontece quando o usuário clica no botão Aprovar no card da tool. Use para landing de várias propriedades antes de um import CSV.",
  input_schema: {
    type: "object",
    properties: {
      object_type: {
        type: "string",
        enum: ["contacts", "companies", "deals", "tickets"],
      },
      properties: {
        type: "array",
        description:
          "Lista de propriedades a criar. Cada item segue o shape de create_hubspot_property (sem object_type — herda do parâmetro pai).",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            label: { type: "string" },
            type: {
              type: "string",
              enum: ["string", "number", "date", "datetime", "enumeration", "bool"],
            },
            field_type: { type: "string" },
            group_name: { type: "string" },
            description: { type: "string" },
            options: { type: "array", items: { type: "object", additionalProperties: true } },
            has_unique_value: { type: "boolean" },
            hidden: { type: "boolean" },
            form_field: { type: "boolean" },
          },
          required: ["name", "label", "type", "field_type"],
        },
      },
      dry_run: {
        type: "boolean",
        description: "Use ausente ou true no primeiro disparo. Servidor força.",
      },
    },
    required: ["object_type", "properties"],
  },
};

type PropertyInput = {
  name: string;
  label: string;
  type: PropertyType;
  field_type: string;
  group_name?: string;
  description?: string;
  options?: unknown[];
  has_unique_value?: boolean;
  hidden?: boolean;
  form_field?: boolean;
};

type Input = {
  object_type: HubspotObjectType;
  properties: PropertyInput[];
  dry_run?: boolean;
};

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null) return { error: "Input deve ser objeto." };
  const obj = raw as Record<string, unknown>;
  if (!isHubspotObjectType(obj.object_type)) {
    return { error: `object_type inválido. Use um de: ${HUBSPOT_OBJECT_TYPES.join(", ")}.` };
  }
  if (!Array.isArray(obj.properties) || obj.properties.length === 0) {
    return { error: "properties[] é obrigatório e não pode ser vazio." };
  }
  if (obj.properties.length > MAX_PROPERTIES_PER_CALL) {
    return {
      error: `Máximo ${MAX_PROPERTIES_PER_CALL} propriedades por chamada (recebido ${obj.properties.length}).`,
    };
  }

  const props: PropertyInput[] = [];
  for (let i = 0; i < obj.properties.length; i++) {
    const p = obj.properties[i];
    if (typeof p !== "object" || p === null || Array.isArray(p)) {
      return { error: `properties[${i}] deve ser objeto.` };
    }
    const pObj = p as Record<string, unknown>;
    if (typeof pObj.name !== "string" || !pObj.name.trim()) {
      return { error: `properties[${i}].name é obrigatório.` };
    }
    if (typeof pObj.label !== "string" || !pObj.label.trim()) {
      return { error: `properties[${i}].label é obrigatório.` };
    }
    if (
      typeof pObj.type !== "string" ||
      !(PROPERTY_TYPES as readonly string[]).includes(pObj.type)
    ) {
      return {
        error: `properties[${i}].type inválido. Use um de: ${PROPERTY_TYPES.join(", ")}.`,
      };
    }
    if (typeof pObj.field_type !== "string" || !pObj.field_type.trim()) {
      return { error: `properties[${i}].field_type é obrigatório.` };
    }
    if (pObj.type === "enumeration") {
      if (!Array.isArray(pObj.options) || pObj.options.length === 0) {
        return { error: `properties[${i}].options é obrigatório para type='enumeration'.` };
      }
    }
    const out: PropertyInput = {
      name: pObj.name.trim(),
      label: pObj.label.trim(),
      type: pObj.type as PropertyType,
      field_type: pObj.field_type.trim(),
    };
    if (typeof pObj.group_name === "string") out.group_name = pObj.group_name;
    if (typeof pObj.description === "string") out.description = pObj.description;
    if (Array.isArray(pObj.options)) out.options = pObj.options;
    if (typeof pObj.has_unique_value === "boolean") out.has_unique_value = pObj.has_unique_value;
    if (typeof pObj.hidden === "boolean") out.hidden = pObj.hidden;
    if (typeof pObj.form_field === "boolean") out.form_field = pObj.form_field;
    props.push(out);
  }

  const result: Input = {
    object_type: obj.object_type,
    properties: props,
  };
  if (typeof obj.dry_run === "boolean") result.dry_run = obj.dry_run;
  return result;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  if (parsed.dry_run !== false) {
    return { isError: false, content: renderPreview(parsed) };
  }

  const body = {
    inputs: parsed.properties.map(toHubspotShape),
  };

  const result = await hubspotFetch<{ results: Array<{ name: string; label: string }> }>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/crm/v3/properties/${parsed.object_type}/batch/create`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };

  const created = result.data.results;
  const list = created.map((p) => `- \`${p.name}\` ("${p.label}")`).join("\n");
  return {
    isError: false,
    content: `${created.length} propriedade(s) criada(s) em ${parsed.object_type}:\n\n${list}`,
  };
}

function toHubspotShape(p: PropertyInput): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: p.name,
    label: p.label,
    type: p.type,
    fieldType: p.field_type,
  };
  if (p.group_name) out.groupName = p.group_name;
  if (p.description) out.description = p.description;
  if (p.options) out.options = p.options;
  if (p.has_unique_value !== undefined) out.hasUniqueValue = p.has_unique_value;
  if (p.hidden !== undefined) out.hidden = p.hidden;
  if (p.form_field !== undefined) out.formField = p.form_field;
  return out;
}

function renderPreview(input: Input): string {
  const rows = input.properties
    .map(
      (p, i) =>
        `| ${i + 1} | \`${p.name}\` | ${p.label} | ${p.type} | ${p.field_type} | ${
          p.type === "enumeration" && p.options ? `${p.options.length} opções` : "—"
        } |`,
    )
    .join("\n");
  return `[Pré-visualização — nada foi gravado ainda]

Vou criar **${input.properties.length} propriedade(s)** no objeto **${input.object_type}**:

| # | Internal | Label | Type | Field Type | Opções |
|---|---|---|---|---|---|
${rows}

Use o botão **Aprovar** no card desta tool para executar.`;
}
