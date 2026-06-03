import { hubspotFetch } from "@/lib/hubspot/api";
import type { Tool, ToolContext, ToolResult } from "./types";
import { explainApiError, HUBSPOT_OBJECT_TYPES, isHubspotObjectType, type HubspotObjectType } from "./shared";

// =============================================================================
// Tool #8 — bulk_upsert_hubspot_objects (write)
//
// Wraps POST /crm/v3/objects/{type}/batch/upsert (HubSpot Batch API).
// HubSpot's native behaviour: match each record by `unique_property`,
// update if found, create if not. That maps to on_conflict="update".
//
// "skip" (create-only for new records) and "fail" (error if any exists)
// require pre-check via search + then create-only — deferred until a real
// need surfaces. v1 accepts only on_conflict="update".
//
// Cap 100 records per call (HubSpot Batch API ceiling). Larger volumes go
// through the file-based bulk roadmap (v1.5+) per plan D4-roadmap.
//
// Rate-limit: each record counts as 1 write. The executor reads
// input.records.length to size the increment.
// =============================================================================

const MAX_RECORDS_PER_CALL = 100;

export const definition: Tool["definition"] = {
  name: "bulk_upsert_hubspot_objects",
  description:
    "Cria/atualiza vários objetos HubSpot de uma vez via Batch API (max 100 por chamada). Match por `unique_property` (ex: 'email' para contatos). on_conflict: 'update' atualiza existentes (única opção no v1). Primeira chamada sem dry_run (ou true) → preview. A execução real acontece quando o usuário clica no botão Aprovar no card da tool. Para imports >100 registros, paginá-los em chamadas separadas; >500, sinalize ao usuário que será suportado em fase futura.",
  input_schema: {
    type: "object",
    properties: {
      object_type: {
        type: "string",
        enum: ["contacts", "companies", "deals", "tickets"],
      },
      records: {
        type: "array",
        description:
          "Array de registros. Cada item é um objeto com `unique_property` setado + as demais propriedades a gravar.",
        items: { type: "object", additionalProperties: true },
        maxItems: MAX_RECORDS_PER_CALL,
      },
      unique_property: {
        type: "string",
        description: "Internal name da propriedade usada como chave (ex: 'email' para contatos).",
      },
      on_conflict: {
        type: "string",
        enum: ["update", "skip", "fail"],
        description: "v1 suporta apenas 'update'. 'skip' e 'fail' planejados para fase futura.",
      },
      dry_run: { type: "boolean" },
    },
    required: ["object_type", "records", "unique_property", "on_conflict"],
  },
};

type Input = {
  object_type: HubspotObjectType;
  records: Array<Record<string, unknown>>;
  unique_property: string;
  on_conflict: "update" | "skip" | "fail";
  dry_run?: boolean;
};

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null) return { error: "Input deve ser objeto." };
  const obj = raw as Record<string, unknown>;
  if (!isHubspotObjectType(obj.object_type)) {
    return { error: `object_type inválido. Use um de: ${HUBSPOT_OBJECT_TYPES.join(", ")}.` };
  }
  if (!Array.isArray(obj.records) || obj.records.length === 0) {
    return { error: "records deve ser array não-vazio." };
  }
  if (obj.records.length > MAX_RECORDS_PER_CALL) {
    return {
      error: `Máximo ${MAX_RECORDS_PER_CALL} records por chamada (recebi ${obj.records.length}). Pagine a operação em chamadas separadas.`,
    };
  }
  for (const r of obj.records) {
    if (typeof r !== "object" || r === null || Array.isArray(r)) {
      return { error: "Cada record deve ser objeto." };
    }
  }
  if (typeof obj.unique_property !== "string" || obj.unique_property.length === 0) {
    return { error: "unique_property é obrigatório (string)." };
  }
  if (obj.on_conflict !== "update" && obj.on_conflict !== "skip" && obj.on_conflict !== "fail") {
    return { error: "on_conflict deve ser 'update', 'skip' ou 'fail'." };
  }
  if (obj.on_conflict !== "update") {
    return {
      error: `on_conflict='${obj.on_conflict}' ainda não é suportado no v1. Use 'update' por enquanto — apenas registros existentes são atualizados, novos são criados; nada é ignorado nem falha.`,
    };
  }
  const records = obj.records as Array<Record<string, unknown>>;
  for (let i = 0; i < records.length; i++) {
    if (records[i][obj.unique_property] === undefined) {
      return {
        error: `Record #${i} não tem a propriedade '${obj.unique_property}' (definida como unique_property).`,
      };
    }
  }
  const out: Input = {
    object_type: obj.object_type,
    records,
    unique_property: obj.unique_property,
    on_conflict: obj.on_conflict,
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

  // Map our records to HubSpot batch upsert input shape.
  const inputs = parsed.records.map((r) => {
    const { [parsed.unique_property]: idValue, ...rest } = r;
    return {
      idProperty: parsed.unique_property,
      id: String(idValue),
      properties: rest,
    };
  });

  const result = await hubspotFetch<{
    status: string;
    results: Array<{ id: string; properties: Record<string, string> }>;
    numErrors?: number;
    errors?: unknown[];
  }>({
    workspaceId: ctx.workspaceId,
    hubspotConnectionId: ctx.hubspotConnectionId,
    path: `/crm/v3/objects/${parsed.object_type}/batch/upsert`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputs }),
    },
  });

  if (!result.ok) return { isError: true, content: explainApiError(result.error) };

  const okCount = result.data.results?.length ?? 0;
  const errCount = result.data.numErrors ?? 0;
  const summary = `Batch upsert concluído: ${okCount} ok, ${errCount} erro(s).`;
  const sample = JSON.stringify(
    {
      status: result.data.status,
      sample_results: result.data.results?.slice(0, 5),
      errors: result.data.errors?.slice(0, 5),
    },
    null,
    2,
  );
  return { isError: false, content: `${summary}\n\n${sample}` };
}

function renderPreview(input: Input): string {
  const sample = input.records.slice(0, 5);
  const allKeys = new Set<string>();
  for (const r of sample) for (const k of Object.keys(r)) allKeys.add(k);
  const headers = [...allKeys];
  const headerRow = `| ${headers.join(" | ")} |`;
  const separator = `| ${headers.map(() => "---").join(" | ")} |`;
  const rows = sample
    .map((r) => `| ${headers.map((h) => formatValue(r[h])).join(" | ")} |`)
    .join("\n");
  const moreLine =
    input.records.length > sample.length
      ? `\n…e mais ${input.records.length - sample.length} registro(s).`
      : "";

  return `[Pré-visualização — nada foi gravado ainda]

Vou processar **${input.records.length}** registro(s) de \`${input.object_type}\` via batch upsert.
- Chave: \`${input.unique_property}\` (matches existentes serão atualizados; demais serão criados)
- on_conflict: \`${input.on_conflict}\`

Amostra (primeiros ${sample.length}):

${headerRow}
${separator}
${rows}${moreLine}

Use o botão **Aprovar** no card desta tool para executar.`;
}

function formatValue(v: unknown): string {
  if (v == null) return "—";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}
