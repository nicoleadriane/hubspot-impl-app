import { anthropic, FAST_MODEL } from "../client";

// =============================================================================
// One-shot helper that generates a short PT-BR title from a longer task
// description. Per plan D8b:
//   - Model: Haiku 4.5 (cheapest tier with good PT-BR output)
//   - Non-streaming, max_tokens 30
//   - Assistant prefill "Título: " + stop_sequence "\n" forces single-line
//     output that Claude completes after the prefix
//
// Used by the task creation form when the user submits a description without
// a title. Failure paths fall back to a truncated description in the caller —
// never blocks task creation.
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

  try {
    const response = await anthropic.messages.create({
      model: FAST_MODEL,
      max_tokens: 30,
      stop_sequences: ["\n"],
      system: SYSTEM,
      messages: [
        { role: "user", content: input.description },
        { role: "assistant", content: PREFILL },
      ],
    });

    const block = response.content[0];
    if (!block || block.type !== "text") {
      return { ok: false, reason: "no_text_block" };
    }

    // Anthropic's prefill behaviour varies: sometimes the response text
    // contains only Claude's continuation, sometimes it includes the prefill.
    // Strip the prefix defensively, then trim.
    const raw = block.text.startsWith(PREFILL) ? block.text.slice(PREFILL.length) : block.text;
    const title = raw.trim();
    if (!title) return { ok: false, reason: "empty_response" };

    return { ok: true, title };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
}
