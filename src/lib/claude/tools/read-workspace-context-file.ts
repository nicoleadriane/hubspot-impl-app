import { readContextFile } from "@/lib/workspace-context/read-context-file";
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
    "Lê o conteúdo de um arquivo de contexto deste workspace. Para arquivos texto/markdown/csv/json, retorna o conteúdo inline. Para PDFs, anexa o documento à resposta para você consultar diretamente. Sempre chame este tool antes de responder sobre conteúdo de um arquivo do catálogo.",
  input_schema: {
    type: "object",
    properties: {
      context_file_id: {
        type: "string",
        description: "UUID do arquivo no catálogo do workspace.",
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

  const result = await readContextFile({ contextFileId: input.context_file_id });
  if (!result.ok) {
    return { isError: true, content: explainContextError(result.error.kind, result.error) };
  }

  const { metadata, bytes } = result.data;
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

  // PDF: upload to Anthropic Files API (with cache), return document block.
  if (mime === "application/pdf") {
    const fileId = await ensureAnthropicFileId(metadata.id, metadata.anthropic_file_id, bytes, metadata.name, mime);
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
): Promise<string | { error: string }> {
  if (cachedFileId) return cachedFileId;

  let uploaded: { id: string };
  try {
    const blob = new Blob([bytes], { type: mimeType });
    // The SDK accepts a Blob/File-like as `file`. Beta header is auto-applied
    // by the `beta.files` namespace.
    const result = await anthropic.beta.files.upload({
      file: new File([blob], filename, { type: mimeType }),
    });
    uploaded = { id: result.id };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { error: `Falha ao enviar o PDF para a Anthropic Files API: ${msg}` };
  }

  // Persist the cache via admin client (RLS does not allow UPDATE for
  // authenticated callers on workspace_context_files).
  const admin = createSupabaseAdminClient();
  await admin
    .from("workspace_context_files")
    .update({
      anthropic_file_id: uploaded.id,
      anthropic_uploaded_at: new Date().toISOString(),
    })
    .eq("id", contextFileId);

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
