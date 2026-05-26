import { readFile } from "@/lib/workspace-files/read-file";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { anthropic } from "../client";
import type { Tool, ToolContext, ToolResult } from "./types";

// =============================================================================
// Tool #1 — read_workspace_file (renamed from read_workspace_context_file by
// ADR 0005). Single read path against `workspace_files`; the row carries its
// own location (Workspace-level or Initiative-level) so the tool does not
// fork by source.
//
// Dispatches by MIME (plan D4c #1):
//   text/plain, text/markdown, text/csv, application/json → inline as text
//   application/pdf → upload to Anthropic Files API (cached per file via
//     workspace_files.anthropic_file_id) and return a document block
//   xlsx/xls → not yet supported (needs container_upload + code execution
//     tool; arrives in a later PR)
//
// Cache strategy: on first PDF read we upload and persist anthropic_file_id
// + anthropic_uploaded_at. Subsequent reads skip the upload and use the
// cached id directly. No TTL in v1 — Anthropic does not document expiration
// for files.
// =============================================================================

export const definition: Tool["definition"] = {
  name: "read_workspace_file",
  description:
    "Lê o conteúdo de um arquivo do workspace — tanto arquivos no nível do workspace quanto arquivos de qualquer iniciativa. Para arquivos texto/markdown/csv/json, retorna o conteúdo inline. Para PDFs, anexa o documento à resposta para você consultar diretamente. Sempre chame este tool antes de responder sobre conteúdo de um arquivo do catálogo.",
  input_schema: {
    type: "object",
    properties: {
      file_id: {
        type: "string",
        description:
          "UUID do arquivo (tabela workspace_files). Pegue do catálogo no system prompt.",
      },
    },
    required: ["file_id"],
  },
};

type Input = { file_id: string };

function parseInput(raw: unknown): Input | null {
  if (typeof raw !== "object" || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.file_id !== "string") return null;
  return { file_id: obj.file_id };
}

export async function execute(rawInput: unknown, _ctx: ToolContext): Promise<ToolResult> {
  const input = parseInput(rawInput);
  if (!input) {
    return { isError: true, content: "Input inválido: file_id é obrigatório (string UUID)." };
  }

  const result = await readFile({ fileId: input.file_id });
  if (!result.ok) {
    return { isError: true, content: explainFileError(result.error.kind, result.error) };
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

  // PDF: upload to Anthropic Files API. Cache file id on the row for reuse.
  if (mime === "application/pdf") {
    const fileId = await ensureAnthropicFileId(
      metadata.id,
      metadata.anthropic_file_id,
      bytes,
      metadata.name,
      mime,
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
  fileId: string,
  cachedFileId: string | null,
  bytes: ArrayBuffer,
  filename: string,
  mimeType: string,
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

  const admin = createSupabaseAdminClient();
  await admin
    .from("workspace_files")
    .update({
      anthropic_file_id: uploaded.id,
      anthropic_uploaded_at: new Date().toISOString(),
    })
    .eq("id", fileId);

  return uploaded.id;
}

function explainFileError(kind: string, err: unknown): string {
  switch (kind) {
    case "not_signed_in":
      return "Sessão expirada. Peça ao usuário para recarregar a página.";
    case "forbidden":
      return "Você não tem permissão para ler este arquivo (não é membro deste workspace).";
    case "not_found":
      return "Arquivo não encontrado neste workspace. Confirme o file_id no catálogo.";
    case "storage_error":
    case "metadata_error":
      return `Erro técnico ao acessar o arquivo: ${(err as { message?: string }).message ?? "desconhecido"}.`;
    default:
      return `Erro ao acessar arquivo: ${kind}.`;
  }
}
