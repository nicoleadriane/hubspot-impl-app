import { getFastModel, getProvider } from "../providers";

// =============================================================================
// One-shot helper that generates a short PT-BR title from a longer task
// description. Per plan D8b:
//   - Model: fast/cheap tier of the active provider (Haiku 4.5 on Anthropic)
//   - Non-streaming, max_tokens 30
//   - Assistant prefill "Título: " + stop_sequence "\n" forces single-line
//     output that the model completes after the prefix
//
// Routes through the ProviderAdapter contract (plan D-PV1). Used by the task
// creation form when the user submits a description without a title. Failure
// paths fall back to a truncated description in the caller — never blocks
// task creation.
// =============================================================================

const SYSTEM = `Você gera títulos curtos para tasks de implementação HubSpot.
Devolva 3-8 palavras em português brasileiro, sem aspas, sem ponto final.
A resposta começa após "Título: ".`;

const PREFILL = "Título: ";

export type GenerateTaskTitleResult =
  | { ok: true; title: string }
  | { ok: false; reason: string };

export async function generateTaskTitle(input: {
  description: string;
}): Promise<GenerateTaskTitleResult> {
  if (!input.description.trim()) {
    return { ok: false, reason: "empty_description" };
  }

  // Task creation is workspace-scoped but provider preference (PR 16) hasn't
  // landed yet — until then, helpers go through Anthropic.
  const provider = getProvider("anthropic");
  const model = getFastModel(provider.id);

  try {
    const response = await provider.createMessage({
      model,
      maxTokens: 30,
      stopSequences: ["\n"],
      systemBlocks: [{ type: "text", text: SYSTEM }],
      messages: [
        { role: "user", content: input.description },
        { role: "assistant", content: PREFILL },
      ],
    });

    const block = response.content[0];
    if (!block || block.type !== "text") {
      return { ok: false, reason: "no_text_block" };
    }

    // Prefill behaviour varies: sometimes the response text contains only
    // the model's continuation, sometimes it includes the prefill. Strip
    // the prefix defensively, then trim.
    const raw = block.text.startsWith(PREFILL) ? block.text.slice(PREFILL.length) : block.text;
    const title = raw.trim();
    if (!title) return { ok: false, reason: "empty_response" };

    return { ok: true, title };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
}
