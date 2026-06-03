import { randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  MAX_FILE_BYTES,
  STORAGE_BUCKET,
  WORKSPACE_LEVEL_PATH_SEGMENT,
  isFileCategory,
  type FileCategory,
} from "@/lib/workspace-files/types";
import type { Tool, ToolContext, ToolResult } from "./types";

// =============================================================================
// Tool — create_workspace_file (write)
//
// Creates text artifacts from chat into the unified workspace_files store.
// This is an internal workspace write, not a HubSpot portal write, so it
// executes directly by default. MVP is intentionally text-only: markdown, txt,
// csv and json.
// =============================================================================

const SCOPES = ["current_initiative", "workspace"] as const;
type Scope = (typeof SCOPES)[number];

const MIME_TYPES = ["text/markdown", "text/plain", "text/csv", "application/json"] as const;
type MimeType = (typeof MIME_TYPES)[number];

const MAX_GENERATED_FILE_BYTES = Math.min(MAX_FILE_BYTES, 1024 * 1024);

export const definition: Tool["definition"] = {
  name: "create_workspace_file",
  description:
    "Cria imediatamente um arquivo texto no Workspace ou na iniciativa atual a partir do chat. Use para transformar respostas em artifacts duráveis: discovery/*.md, output/*.md, output/*.csv, test-data/*.json etc. Não precisa de aprovação quando for apenas arquivo interno do workspace. MVP aceita apenas .md, .txt, .csv e .json.",
  input_schema: {
    type: "object",
    properties: {
      scope: {
        type: "string",
        enum: ["current_initiative", "workspace"],
        description:
          "Onde salvar. Default/recomendado: current_initiative. Use workspace apenas para contexto compartilhado entre iniciativas.",
      },
      category: {
        type: "string",
        enum: ["context", "discovery", "output", "test-data"],
        description:
          "Pasta semântica. discovery para investigação, output para entrega, context para fonte de verdade, test-data para amostras.",
      },
      name: {
        type: "string",
        description:
          "Nome do arquivo com extensão .md, .txt, .csv ou .json. Não inclua caminho ou barras.",
      },
      mime_type: {
        type: "string",
        enum: ["text/markdown", "text/plain", "text/csv", "application/json"],
        description:
          "Opcional. Se omitido, será inferido pela extensão do name.",
      },
      content: {
        type: "string",
        description: "Conteúdo completo do arquivo em UTF-8.",
      },
      description: {
        type: "string",
        description: "Descrição curta opcional para a tabela workspace_files.",
      },
      dry_run: {
        type: "boolean",
        description:
          "Opcional. Use true apenas se o usuário pedir explicitamente uma prévia sem salvar. O padrão é criar o arquivo.",
      },
    },
    required: ["category", "name", "content"],
  },
};

type Input = {
  scope: Scope;
  category: FileCategory;
  name: string;
  mimeType: MimeType;
  content: string;
  description?: string;
  dryRun?: boolean;
};

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null) return { error: "Input deve ser objeto." };
  const obj = raw as Record<string, unknown>;

  const scope =
    typeof obj.scope === "string" && (SCOPES as readonly string[]).includes(obj.scope)
      ? (obj.scope as Scope)
      : "current_initiative";

  if (typeof obj.category !== "string" || !isFileCategory(obj.category)) {
    return {
      error: "category inválida. Use uma de: context, discovery, output, test-data.",
    };
  }
  if (typeof obj.name !== "string" || !obj.name.trim()) {
    return { error: "name é obrigatório." };
  }
  const name = obj.name.trim();
  if (name.includes("/") || name.includes("\\")) {
    return { error: "name deve ser apenas o nome do arquivo, sem caminho ou barras." };
  }
  if (name.length > 180) {
    return { error: "name deve ter no máximo 180 caracteres." };
  }

  if (typeof obj.content !== "string" || obj.content.length === 0) {
    return { error: "content é obrigatório e não pode ser vazio." };
  }
  const sizeBytes = Buffer.byteLength(obj.content, "utf-8");
  if (sizeBytes > MAX_GENERATED_FILE_BYTES) {
    return {
      error: `Arquivo gerado excede ${formatBytes(MAX_GENERATED_FILE_BYTES)}. Atual: ${formatBytes(sizeBytes)}.`,
    };
  }

  const inferred = inferMimeType(name);
  if (!inferred) {
    return { error: "Extensão não suportada. Use .md, .txt, .csv ou .json." };
  }
  let mimeType = inferred;
  if (typeof obj.mime_type === "string") {
    if (!(MIME_TYPES as readonly string[]).includes(obj.mime_type)) {
      return { error: "mime_type inválido para criação por chat." };
    }
    mimeType = obj.mime_type as MimeType;
  }
  if (!extensionMatchesMime(name, mimeType)) {
    return {
      error: `Extensão do arquivo não combina com mime_type ${mimeType}. Ajuste name ou mime_type.`,
    };
  }
  if (mimeType === "application/json") {
    try {
      JSON.parse(obj.content);
    } catch (err) {
      return {
        error: `content não é JSON válido: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  const out: Input = {
    scope,
    category: obj.category,
    name,
    mimeType,
    content: obj.content,
  };
  if (typeof obj.description === "string" && obj.description.trim()) {
    out.description = obj.description.trim();
  }
  if (typeof obj.dry_run === "boolean") out.dryRun = obj.dry_run;
  return out;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const admin = createSupabaseAdminClient();
  const initiativeId = parsed.scope === "current_initiative" ? ctx.initiativeId : null;
  const duplicate = await findExistingFile({
    workspaceId: ctx.workspaceId,
    initiativeId,
    category: parsed.category,
    name: parsed.name,
  });
  if (duplicate.error) {
    return { isError: true, content: duplicate.error };
  }
  if (duplicate.file) {
    const location = initiativeId ? "iniciativa atual" : "workspace";
    return {
      isError: true,
      content: `Já existe um arquivo chamado \`${parsed.name}\` em ${parsed.category} na ${location} (file_id: \`${duplicate.file.id}\`). Para criar outro artifact, escolha um nome diferente, por exemplo adicionando data, versão ou sufixo de assunto.`,
    };
  }

  if (parsed.dryRun === true) {
    return { isError: false, content: renderPreview(parsed) };
  }

  const fileId = randomUUID();
  const initiativeSegment = initiativeId ?? WORKSPACE_LEVEL_PATH_SEGMENT;
  const storagePath = `${ctx.workspaceId}/${initiativeSegment}/${fileId}/${sanitizeForStorageKey(parsed.name)}`;
  const bytes = Buffer.from(parsed.content, "utf-8");

  const upload = await admin.storage.from(STORAGE_BUCKET).upload(storagePath, bytes, {
    contentType: parsed.mimeType,
    upsert: false,
  });
  if (upload.error) {
    return { isError: true, content: `Erro ao salvar blob no Storage: ${upload.error.message}` };
  }

  const { data, error } = await admin
    .from("workspace_files")
    .insert({
      id: fileId,
      workspace_id: ctx.workspaceId,
      initiative_id: initiativeId,
      category: parsed.category,
      name: parsed.name,
      mime_type: parsed.mimeType,
      size_bytes: bytes.byteLength,
      storage_path: storagePath,
      description: parsed.description ?? null,
      uploaded_by: ctx.userId,
    })
    .select("id, name, category, size_bytes, initiative_id")
    .single();

  if (error || !data) {
    await admin.storage.from(STORAGE_BUCKET).remove([storagePath]);
    return {
      isError: true,
      content: `Erro ao gravar metadata do arquivo: ${error?.message ?? "insert retornou vazio"}`,
    };
  }

  const location = data.initiative_id ? "iniciativa atual" : "workspace";
  return {
    isError: false,
    content: `Arquivo criado: \`${data.name}\` (${data.category}, ${formatBytes(data.size_bytes)}) na ${location}. file_id: \`${data.id}\`.`,
  };
}

function renderPreview(input: Input): string {
  const sizeBytes = Buffer.byteLength(input.content, "utf-8");
  const location = input.scope === "current_initiative" ? "iniciativa atual" : "workspace";
  const excerpt = input.content.length > 1600 ? `${input.content.slice(0, 1600)}\n...` : input.content;

  return `[Pré-visualização — nada foi gravado ainda]

Vou criar 1 arquivo no **${location}**:

| Campo | Valor |
|---|---|
| nome | ${input.name} |
| pasta | ${input.category} |
| tipo | ${input.mimeType} |
| tamanho | ${formatBytes(sizeBytes)} |
| descrição | ${input.description ?? "—"} |

Conteúdo proposto:

\`\`\`
${excerpt}
\`\`\`

Se quiser salvar, peça ao chat para criar o arquivo sem \`dry_run\`.`;
}

async function findExistingFile(input: {
  workspaceId: string;
  initiativeId: string | null;
  category: FileCategory;
  name: string;
}): Promise<{ file: { id: string } | null; error?: string }> {
  const admin = createSupabaseAdminClient();
  let query = admin
    .from("workspace_files")
    .select("id")
    .eq("workspace_id", input.workspaceId)
    .eq("category", input.category)
    .eq("name", input.name);

  query =
    input.initiativeId === null
      ? query.is("initiative_id", null)
      : query.eq("initiative_id", input.initiativeId);

  const { data, error } = await query.maybeSingle();
  if (error) {
    return { file: null, error: `Erro ao verificar arquivo existente: ${error.message}` };
  }
  return { file: data ? { id: data.id } : null };
}

function inferMimeType(name: string): MimeType | null {
  const lower = name.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "text/markdown";
  if (lower.endsWith(".txt")) return "text/plain";
  if (lower.endsWith(".csv")) return "text/csv";
  if (lower.endsWith(".json")) return "application/json";
  return null;
}

function extensionMatchesMime(name: string, mimeType: MimeType): boolean {
  const inferred = inferMimeType(name);
  if (!inferred) return false;
  return inferred === mimeType;
}

function sanitizeForStorageKey(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  const base = lastDot > 0 ? filename.slice(0, lastDot) : filename;
  const ext = lastDot > 0 ? filename.slice(lastDot) : "";
  const safeBase = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, "");
  return (safeBase || "file") + safeExt;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
