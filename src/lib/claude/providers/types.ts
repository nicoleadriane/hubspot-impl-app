import type Anthropic from "@anthropic-ai/sdk";
import type { SystemPromptBlock } from "../system-prompt";

// =============================================================================
// ProviderAdapter contract (plan D-PV1). Every model API call routes through a
// provider implementing this interface. The current app-internal wire format is
// Anthropic-compatible content blocks + stream events. Non-Anthropic adapters
// translate at their own boundary, so the chat loop, SSE protocol, and UI
// consumer stay provider-agnostic.
//
// Capabilities are static per provider, not per call. The chat loop and the
// system prompt builder can branch on them (e.g., skip the web_search rule
// in persona for providers without webSearch).
// =============================================================================

export type ProviderId = "anthropic" | "ollama" | "bedrock" | "vertex";

// Provider-neutral aliases for the app's current LLM wire contract. They still
// point to Anthropic SDK types today because Anthropic is the canonical format
// the chat loop and UI already understand. Bedrock/Vertex adapters must map
// their native request/response shapes into these aliases until we intentionally
// change the app wire format.
export type ProviderSystemBlock = SystemPromptBlock;
export type ProviderToolDefinition = Anthropic.Messages.Tool;
export type ProviderMessageParam = Anthropic.Messages.MessageParam;
export type ProviderContentBlockParam = Anthropic.Messages.ContentBlockParam;
export type ProviderStreamEvent = Anthropic.Messages.RawMessageStreamEvent;
export type ProviderAssistantMessage = Anthropic.Messages.Message;
export type ProviderUsage = Anthropic.Messages.Usage;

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

export type ProviderRequest = {
  model: string;
  systemBlocks: ProviderSystemBlock[];
  tools?: ProviderToolDefinition[];
  messages: ProviderMessageParam[];
  maxTokens: number;
  stopSequences?: string[];
};

export type ProviderTurn = {
  // Provider-neutral wire format: Anthropic SSE event shape. OllamaProvider
  // synthesises events matching this shape so the SSE route and UI never
  // need to branch on provider id.
  events: AsyncIterable<ProviderStreamEvent>;
  // Resolves once the stream completes. Throws if the upstream errors.
  finalMessage(): Promise<ProviderAssistantMessage>;
};

export interface ProviderAdapter {
  readonly id: ProviderId;
  readonly capabilities: ProviderCapabilities;

  // Multi-turn-friendly streaming. Each call covers one assistant turn; the
  // chat loop calls it repeatedly until stop_reason !== "tool_use".
  streamChatTurn(input: ProviderRequest): ProviderTurn;

  // One-shot non-streaming completion. Used by helpers (title generation,
  // summaries) where the streaming protocol is overhead.
  createMessage(input: ProviderRequest): Promise<ProviderAssistantMessage>;

  // Cost computation lives on the provider so each provider can plug its own
  // pricing table. Self-hosted providers (Ollama) return 0.
  computeCostMicroUsd(model: string, usage: ProviderUsage): number;
}

// Backwards-compatible names while the rest of the app moves from "ChatProvider"
// wording to "ProviderAdapter".
export type ChatProvider = ProviderAdapter;
export type ChatTurnInput = ProviderRequest;
export type ChatTurnHandle = ProviderTurn;
