import { readContextFile } from "@/lib/workspace-context/read-context-file";
import { readInitiativeFile } from "@/lib/initiative-files/read-initiative-file";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { anthropic } from "../client";
import type { Tool, ToolContext, ToolResult } from "./types";

// =============================================================================
// Tool #1 — read_workspace_context_file
//
// Dispatches by MIME (plan D4c #1):
//   text/plain, text/markdown, text/csv, application/json → inline as text
//   application/pdf → upload to Anthropic Files API (cached per file via
//     workspace_context_files.anthropic_file_id) and return a document block
//   xlsx/xls → not yet supported (needs container_upload + code execution
//     tool; arrives in a later PR)
//
// Cache strategy: on first PDF read we upload and persist anthropic_file_id
// + anthropic_uploaded_at. Subsequent reads skip the upload and use the
// cached id directly. No TTL in v1 — Anthropic does not document expiration
// for files.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "read_workspace_context_file",
  description:
    "Lê o conteúdo de um arquivo do catálogo deste workspace — tanto Workspace Context Files (Client-wide) quanto Initiative Files (de qualquer iniciativa do workspace). Para arquivos texto/markdown/csv/json, retorna o conteúdo inline. Para PDFs, anexa o documento à resposta para você consultar diretamente. Sempre chame este tool antes de responder sobre conteúdo de um arquivo do catálogo.",
  input_schema: {
    type: "object",
    properties: {
      context_file_id: {
        type: "string",
        description: "UUID do arquivo no catálogo do workspace (de qualquer das duas tabelas: workspace_context_files ou initiative_files).",
      },
    },
    required: ["context_file_id"],
  },
};

type Input = { context_file_id: string };

function parseInput(raw: unknown): Input | null {
  if (typeof raw !== "object" || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.context_file_id !== "string") return null;
  return { context_file_id: obj.context_file_id };
}

export async function execute(rawInput: unknown, _ctx: ToolContext): Promise<ToolResult> {
  const input = parseInput(rawInput);
  if (!input) {
    return { isError: true, content: "Input inválido: context_file_id é obrigatório (string UUID)." };
  }

  // Try Workspace Context Files first. If not found, fall back to Initiative
  // Files — same UUID space, the model passes whichever id it picked from
  // the catalog. RLS gates each table independently.
  const wsResult = await readContextFile({ contextFileId: input.context_file_id });

  type FileShape = {
    id: string;
    name: string;
    mime_type: string;
    anthropic_file_id: string | null;
  };
  let metadata: FileShape;
  let bytes: ArrayBuffer;
  let source: "workspace" | "initiative";

  if (wsResult.ok) {
    metadata = wsResult.data.metadata;
    bytes = wsResult.data.bytes;
    source = "workspace";
  } else if (wsResult.error.kind === "not_found") {
    const initiativeResult = await readInitiativeFile({ fileId: input.context_file_id });
    if (!initiativeResult.ok) {
      return {
        isError: true,
        content: explainContextError(initiativeResult.error.kind, initiativeResult.error),
      };
    }
    // Initiative File row doesn't carry anthropic_file_id today — PDF
    // caching across reads still works via a fresh upload per call. Same
    // semantics, slightly less efficient. A future migration can add the
    // column to initiative_files if PDF reads become hot.
    metadata = {
      id: initiativeResult.data.metadata.id,
      name: initiativeResult.data.metadata.name,
      mime_type: initiativeResult.data.metadata.mime_type,
      anthropic_file_id: null,
    };
    bytes = initiativeResult.data.bytes;
    source = "initiative";
  } else {
    return { isError: true, content: explainContextError(wsResult.error.kind, wsResult.error) };
  }

  const mime = metadata.mime_type;

  // Text-ish MIMEs: decode and return inline.
  if (
    mime === "text/plain" ||
    mime === "text/markdown" ||
    mime === "text/csv" ||
    mime === "application/json"
  ) {
    const text = new TextDecoder("utf-8").decode(bytes);
    return { isError: false, content: text };
  }

  // PDF: upload to Anthropic Files API. Workspace Context Files cache the
  // file id back into the row for future reads; Initiative Files don't have
  // the column yet, so they upload fresh each call.
  if (mime === "application/pdf") {
    const fileId = await ensureAnthropicFileId(
      metadata.id,
      metadata.anthropic_file_id,
      bytes,
      metadata.name,
      mime,
      source === "workspace",
    );
    if (typeof fileId !== "string") {
      return { isError: true, content: fileId.error };
    }
    return {
      isError: false,
      content: [
        {
          type: "text",
          text: `Documento PDF "${metadata.name}" disponível para consulta.`,
        },
        {
          type: "document",
          source: { type: "file", file_id: fileId },
        },
      ],
    };
  }

  // XLSX/XLS: defer. Code execution tool with container_upload arrives later.
  if (
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mime === "application/vnd.ms-excel"
  ) {
    return {
      isError: true,
      content:
        "Planilhas (XLSX/XLS) ainda não são lidas pelo Claude. O suporte chegará junto com a ferramenta de execução de código em uma fase posterior. Por enquanto, peça ao usuário para converter para CSV ou compartilhar o conteúdo relevante em texto.",
    };
  }

  return {
    isError: true,
    content: `Tipo de arquivo "${mime}" não está na whitelist de MIMEs lidos por este tool.`,
  };
}

async function ensureAnthropicFileId(
  contextFileId: string,
  cachedFileId: string | null,
  bytes: ArrayBuffer,
  filename: string,
  mimeType: string,
  cacheBack: boolean,
): Promise<string | { error: string }> {
  if (cachedFileId) return cachedFileId;

  let uploaded: { id: string };
  try {
    const blob = new Blob([bytes], { type: mimeType });
    const result = await anthropic.beta.files.upload({
      file: new File([blob], filename, { type: mimeType }),
    });
    uploaded = { id: result.id };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { error: `Falha ao enviar o PDF para a Anthropic Files API: ${msg}` };
  }

  // Persist the cache for Workspace Context Files only. Initiative Files
  // don't have the column yet — fresh upload each call (slower but correct).
  if (cacheBack) {
    const admin = createSupabaseAdminClient();
    await admin
      .from("workspace_context_files")
      .update({
        anthropic_file_id: uploaded.id,
        anthropic_uploaded_at: new Date().toISOString(),
      })
      .eq("id", contextFileId);
  }

  return uploaded.id;
}

function explainContextError(kind: string, err: unknown): string {
  switch (kind) {
    case "not_signed_in":
      return "Sessão expirada. Peça ao usuário para recarregar a página.";
    case "forbidden":
      return "Você não tem permissão para ler este arquivo (não é membro deste workspace).";
    case "not_found":
      return "Arquivo não encontrado neste workspace. Confirme o context_file_id no catálogo.";
    case "storage_error":
    case "metadata_error":
      return `Erro técnico ao acessar o arquivo: ${(err as { message?: string }).message ?? "desconhecido"}.`;
    default:
      return `Erro ao acessar arquivo: ${kind}.`;
  }
}
