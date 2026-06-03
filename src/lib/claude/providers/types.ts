import type Anthropic from "@anthropic-ai/sdk";
import type { SystemPromptBlock } from "../system-prompt";

// =============================================================================
// ChatProvider seam (plan D-PV1). Every model API call routes through a
// provider implementing this interface. Wire format remains Anthropic content
// blocks + Anthropic stream events — non-Anthropic providers translate at
// their own boundary, so the chat loop, the SSE protocol, and the UI consumer
// stay provider-agnostic.
//
// Capabilities are static per provider, not per call. The chat loop and the
// system prompt builder can branch on them (e.g., skip the web_search rule
// in persona for providers without webSearch).
// =============================================================================

export type ProviderId = "anthropic" | "ollama" | "bedrock" | "vertex";

export type ProviderCapabilities = {
  // ephemeral prompt-cache markers reduce input cost (Anthropic-only)
  promptCaching: boolean;
  // upload + reference PDFs/XLSX by file_id source block (Anthropic-only)
  filesApi: boolean;
  // hosted web_search tool the provider runs server-side (Anthropic-only)
  webSearch: boolean;
  // trailing assistant message acts as prefix the model continues from
  prefilling: boolean;
  // model may emit multiple tool_use blocks in one assistant turn
  parallelToolUse: boolean;
};

export type ChatTurnInput = {
  model: string;
  systemBlocks: SystemPromptBlock[];
  tools?: Anthropic.Messages.Tool[];
  messages: Anthropic.Messages.MessageParam[];
  maxTokens: number;
  stopSequences?: string[];
};

export type ChatTurnHandle = {
  // Provider-neutral wire format: Anthropic SSE event shape. OllamaProvider
  // synthesises events matching this shape so the SSE route and UI never
  // need to branch on provider id.
  events: AsyncIterable<Anthropic.Messages.RawMessageStreamEvent>;
  // Resolves once the stream completes. Throws if the upstream errors.
  finalMessage(): Promise<Anthropic.Messages.Message>;
};

export interface ChatProvider {
  readonly id: ProviderId;
  readonly capabilities: ProviderCapabilities;

  // Multi-turn-friendly streaming. Each call covers one assistant turn; the
  // chat loop calls it repeatedly until stop_reason !== "tool_use".
  streamChatTurn(input: ChatTurnInput): ChatTurnHandle;

  // One-shot non-streaming completion. Used by helpers (title generation,
  // summaries) where the streaming protocol is overhead.
  createMessage(input: ChatTurnInput): Promise<Anthropic.Messages.Message>;

  // Cost computation lives on the provider so each provider can plug its own
  // pricing table. Self-hosted providers (Ollama) return 0.
  computeCostMicroUsd(model: string, usage: Anthropic.Messages.Usage): number;
}
