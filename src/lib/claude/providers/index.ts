import { AnthropicProvider } from "./anthropic";
import type { ChatProvider, ProviderId } from "./types";

// =============================================================================
// Provider factory. Today only Anthropic is wired. Other provider ids are
// registered but disabled until their adapters exist. The chat loop and helpers
// import getProvider, never the concrete classes — that's the seam.
//
// A single instance per provider id is cached: providers are stateless aside
// from their SDK clients, and reusing keeps connection pools warm.
//
// Provider/model registry and validation live in registry.ts so tests and UI
// can import them without constructing concrete SDK clients.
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
      throw new Error("OllamaProvider not implemented yet");
    case "bedrock":
      throw new Error("BedrockProvider not implemented yet");
    case "vertex":
      throw new Error("VertexProvider not implemented yet");
    default: {
      const exhaustive: never = id;
      throw new Error(`Unknown provider: ${String(exhaustive)}`);
    }
  }

  cache.set(id, provider);
  return provider;
}

export {
  getDefaultModel,
  getFastModel,
  isModelValidForProvider,
  isProviderAvailable,
  isProviderId,
  PROVIDER_AVAILABLE,
  PROVIDER_CAPABILITIES,
  PROVIDER_IDS,
  PROVIDER_LABELS,
  PROVIDER_MODELS,
  resolveModel,
  validateInitiativeProviderModel,
  validateTaskModel,
} from "./registry";
export type { ProviderModel, ProviderModelValidation } from "./registry";
export type { ChatProvider, ChatTurnInput, ChatTurnHandle, ProviderId, ProviderCapabilities } from "./types";
