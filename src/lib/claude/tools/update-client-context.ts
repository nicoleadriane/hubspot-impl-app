import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Tool, ToolContext, ToolResult } from "./types";

// =============================================================================
// Tool #5 — update_client_context
//
// Proposes then replaces workspaces.context with new markdown after approval.
// Per plan D5c: replace-total semantics (no append/patch), 45 KB cap.
// Updates context_updated_at and context_updated_by_message_id (the assistant
// turn that triggered).
//
// The persona rule 5 instructs Claude to call this selectively — only for
// durable facts about the client, not per-turn chatter, and not for data
// that lives in context files or HubSpot itself.
// =============================================================================

const MAX_CONTEXT_BYTES = 45 * 1024;

export const definition: Tool["definition"] = {
  name: "update_client_context",
  description:
    "Propõe e, após aprovação do usuário, substitui o contexto persistente do cliente (context.md do workspace) por um novo markdown completo. Use seletivamente: apenas para fatos duráveis sobre o cliente (preferências, restrições, decisões arquiteturais, contatos-chave, pendências de longo prazo). NÃO use para registrar detalhes de conversa atual nem dados que já estão em arquivos de contexto ou no HubSpot. O markdown enviado substitui INTEIRAMENTE o contexto anterior — inclua tudo o que deve permanecer. Cap de 45 KB.",
  input_schema: {
    type: "object",
    properties: {
      markdown: {
        type: "string",
        description: "Novo conteúdo completo do context.md em markdown PT-BR.",
      },
      dry_run: {
        type: "boolean",
        description:
          "Opcional. Use true ou omita na primeira chamada para mostrar uma proposta revisável sem gravar.",
      },
    },
    required: ["markdown"],
  },
};

type Input = { markdown: string; dryRun?: boolean };

function parseInput(raw: unknown): Input | { error: string } {
  if (typeof raw !== "object" || raw === null) return { error: "Input deve ser objeto." };
  const obj = raw as Record<string, unknown>;
  if (typeof obj.markdown !== "string") return { error: "markdown é obrigatório (string)." };
  const input: Input = { markdown: obj.markdown };
  if (typeof obj.dry_run === "boolean") input.dryRun = obj.dry_run;
  return input;
}

export async function execute(rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseInput(rawInput);
  if ("error" in parsed) return { isError: true, content: parsed.error };

  const sizeBytes = Buffer.byteLength(parsed.markdown, "utf-8");
  if (sizeBytes > MAX_CONTEXT_BYTES) {
    return {
      isError: true,
      content: `Limite de 45 KB excedido. Atual = ${sizeBytes} bytes. Consolide entradas obsoletas antes de tentar novamente.`,
    };
  }

  if (parsed.dryRun === true) {
    return {
      isError: false,
      content: renderPreview(parsed.markdown, sizeBytes),
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("workspaces")
    .update({
      context: parsed.markdown,
      context_updated_at: new Date().toISOString(),
      context_updated_by_message_id: ctx.claudeMessageId,
    })
    .eq("id", ctx.workspaceId);

  if (error) {
    return { isError: true, content: `Erro ao gravar contexto: ${error.message}` };
  }

  return {
    isError: false,
    content: `Contexto do cliente atualizado (${sizeBytes} bytes). O painel do Workspace aponta para esta conversa como origem, e a próxima conversa neste workspace começa com o novo conteúdo carregado.`,
  };
}

function renderPreview(markdown: string, sizeBytes: number): string {
  const excerpt = markdown.length > 5000 ? `${markdown.slice(0, 5000)}\n\n...` : markdown;

  return `[Pré-visualização — nada foi gravado ainda]

Você vai substituir o context.md completo do cliente.

Tamanho: ${sizeBytes} bytes

Conteúdo proposto:

${excerpt}

Confirme para salvar este conteúdo como o novo contexto durável do cliente.`;
}
