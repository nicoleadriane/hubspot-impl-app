import { AnthropicProvider } from "./anthropic";
import type { ChatProvider, ProviderId } from "./types";

// =============================================================================
// Provider factory. Today only Anthropic is wired. OllamaProvider lands in
// PR 15; once it exists this switch grows a case. The chat loop and helpers
// import getProvider, never the concrete classes — that's the seam.
//
// A single instance per provider id is cached: providers are stateless aside
// from their SDK clients, and reusing keeps connection pools warm.
// =============================================================================

const cache = new Map<ProviderId, ChatProvider>();

export function getProvider(id: ProviderId): ChatProvider {
  const existing = cache.get(id);
  if (existing) return existing;

  let provider: ChatProvider;
  switch (id) {
    case "anthropic":
      provider = new AnthropicProvider();
      break;
    case "ollama":
      throw new Error("OllamaProvider not implemented yet (PR 15)");
    default: {
      const exhaustive: never = id;
      throw new Error(`Unknown provider: ${String(exhaustive)}`);
    }
  }

  cache.set(id, provider);
  return provider;
}

// Default model per provider. Used when a workspace has not yet picked a
// preferred model (PR 16). Anthropic default mirrors plan D7e.
export function getDefaultModel(providerId: ProviderId): string {
  switch (providerId) {
    case "anthropic":
      return "claude-sonnet-4-6";
    case "ollama":
      return "qwen2.5:7b";
  }
}

// Fast/cheap model for one-shot helpers (title generation, summaries). Plan
// D8b: Haiku 4.5 for Anthropic. Ollama uses the same default as chat — no
// equivalent of a "smaller, cheaper" tier when self-hosted.
export function getFastModel(providerId: ProviderId): string {
  switch (providerId) {
    case "anthropic":
      return "claude-haiku-4-5-20251001";
    case "ollama":
      return "qwen2.5:7b";
  }
}

export type { ChatProvider, ChatTurnInput, ChatTurnHandle, ProviderId, ProviderCapabilities } from "./types";
