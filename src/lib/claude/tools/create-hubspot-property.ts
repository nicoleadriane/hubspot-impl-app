import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import {
  explainApiError,
  HUBSPOT_OBJECT_TYPES,
  isHubspotObjectType,
  type HubspotObjectType,
} from "./shared";

// =============================================================================
// Tool — create_hubspot_property (write)
//
// Creates one custom property on a CRM object type (contacts / companies /
// deals / tickets). Hits POST /crm/v3/properties/{objectType}.
//
// Write-tool semantics: the executor forces dry_run on first attempt, the
// user approves with the UI button, and the server replays the reviewed input
// with dry_run=false. Same dance as create_hubspot_object.
//
// Property deletion is destructive metadata: HubSpot archives the property
// rather than dropping data, but the action still has portal-wide reach.
// Hence write-gated.
// =============================================================================

const PROPERTY_TYPES = ["string", "number", "date", "datetime", "enumeration", "bool"] as const;
type PropertyType = (typeof PROPERTY_TYPES)[number];

export const definition: Tool["definition"] = {
  name: "create_hubspot_property",
  description:
    "Cria uma propriedade customizada num tipo de objeto CRM (contatos, empresas, negócios ou tickets). Endpoint: POST /crm/v3/properties/{object_type}. Sempre dispare primeiro sem dry_run — o servidor força pré-visualização. A execução real acontece quando o usuário clica no botão Aprovar no card da tool. Para criar várias de uma vez, prefira bulk_create_hubspot_properties.",
  input_schema: {
    type: "object",
    properties: {
      object_type: {
        type: "string",
        enum: ["contacts", "companies", "deals", "tickets"],
      },
      name: {
        type: "string",
        description:
          "Internal name da propriedade (snake_case sem espaços; ex: nome_pet). Imutável depois de criada.",
      },
      label: {
        type: "string",
        description: "Label exibida na UI HubSpot (ex: 'Nome do Pet').",
      },
      type: {
        type: "string",
        enum: ["string", "number", "date", "datetime", "enumeration", "bool"],
        description:
          "Tipo do dado. enumeration exige options[]; date é dia/mês/ano; datetime tem hora.",
      },
      field_type: {
        type: "string",
        description:
          "Como a propriedade é renderizada na UI: text, textarea, number, date, select, radio, checkbox, booleancheckbox, phonenumber, etc.",
      },
      group_name: {
        type: "string",
        description:
          "Grupo da propriedade no portal (ex: 'contactinformation', 'companyinformation'). Default sensato por objeto se omitido.",
      },
      description: {
        type: "string",
        description: "Texto de ajuda exibido no portal junto à propriedade.",
      },
      options: {
        type: "array",
        description:
          "Necessário quando type='enumeration'. Cada opção: { label, value, displayOrder?, hidden? }.",
        items: { type: "object", additionalProperties: true },
      },
      has_unique_value: {
        type: "boolean",
        description: "Default false. Se true, valor único por registro.",
      },
      hidden: {
        type: "boolean",
        description: "Default false. Esconde a propriedade da UI mas não dos dados.",
      },
      form_field: {
        type: "boolean",
        description: "Se true, fica disponível em forms HubSpot.",
      },
      dry_run: {
        type: "boolean",
        description: "Use ausente ou true no primeiro disparo. Servidor força.",
      },
    },
    required: ["object_type", "name", "label", "type", "field_type"],
  },
};

type Input = {
  object_type: HubspotObjectType;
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
  dry_run?: boolean;
};

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null) return { error: "Input deve ser objeto." };
  const obj = raw as Record<string, unknown>;
  if (!isHubspotObjectType(obj.object_type)) {
    return { error: `object_type inválido. Use um de: ${HUBSPOT_OBJECT_TYPES.join(", ")}.` };
  }
  if (typeof obj.name !== "string" || !obj.name.trim()) {
    return { error: "name (internal name) é obrigatório." };
  }
  if (typeof obj.label !== "string" || !obj.label.trim()) {
    return { error: "label é obrigatória." };
  }
  if (typeof obj.type !== "string" || !(PROPERTY_TYPES as readonly string[]).includes(obj.type)) {
    return { error: `type inválido. Use um de: ${PROPERTY_TYPES.join(", ")}.` };
  }
  if (typeof obj.field_type !== "string" || !obj.field_type.trim()) {
    return { error: "field_type é obrigatório (text/select/date/etc)." };
  }
  if (obj.type === "enumeration") {
    if (!Array.isArray(obj.options) || obj.options.length === 0) {
      return { error: "type='enumeration' exige options[] não-vazio." };
    }
  }
  const out: Input = {
    object_type: obj.object_type,
    name: obj.name.trim(),
    label: obj.label.trim(),
    type: obj.type as PropertyType,
    field_type: obj.field_type.trim(),
  };
  if (typeof obj.group_name === "string") out.group_name = obj.group_name;
  if (typeof obj.description === "string") out.description = obj.description;
  if (Array.isArray(obj.options)) out.options = obj.options;
  if (typeof obj.has_unique_value === "boolean") out.has_unique_value = obj.has_unique_value;
  if (typeof obj.hidden === "boolean") out.hidden = obj.hidden;
  if (typeof obj.form_field === "boolean") out.form_field = obj.form_field;
  if (typeof obj.dry_run === "boolean") out.dry_run = obj.dry_run;
  return out;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  if (parsed.dry_run !== false) {
    return { isError: false, content: renderPreview(parsed) };
  }

  const body = toHubspotBody(parsed);
  const result = await hubspotFetch<{ name: string; label: string }>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/crm/v3/properties/${parsed.object_type}`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };

  return {
    isError: false,
    content: `Propriedade criada: \`${result.data.name}\` ("${result.data.label}") em ${parsed.object_type}.`,
  };
}

function toHubspotBody(input: Input): Record<string, unknown> {
  const body: Record<string, unknown> = {
    name: input.name,
    label: input.label,
    type: input.type,
    fieldType: input.field_type,
  };
  if (input.group_name) body.groupName = input.group_name;
  if (input.description) body.description = input.description;
  if (input.options) body.options = input.options;
  if (input.has_unique_value !== undefined) body.hasUniqueValue = input.has_unique_value;
  if (input.hidden !== undefined) body.hidden = input.hidden;
  if (input.form_field !== undefined) body.formField = input.form_field;
  return body;
}

function renderPreview(input: Input): string {
  const rows = [
    ["object_type", input.object_type],
    ["name (internal)", input.name],
    ["label", input.label],
    ["type", input.type],
    ["field_type", input.field_type],
    ["group_name", input.group_name ?? "(default do objeto)"],
    ["description", input.description ?? "—"],
  ];
  if (input.type === "enumeration" && input.options) {
    rows.push(["options", `${input.options.length} valores`]);
  }
  const table = rows.map(([k, v]) => `| ${k} | ${v} |`).join("\n");
  return `[Pré-visualização — nada foi gravado ainda]

Vou criar 1 propriedade no objeto **${input.object_type}**:

| Campo | Valor |
|---|---|
${table}

Use o botão **Aprovar** no card desta tool para executar.`;
}
