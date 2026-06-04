import { AnthropicProvider } from "./anthropic";
import { BedrockProvider } from "./bedrock";
import { isProviderAvailable, PROVIDER_LABELS } from "./registry";
import type { ProviderAdapter, ProviderId } from "./types";

// =============================================================================
// Provider factory. Today only Anthropic is wired. Other provider ids are
// registered but disabled until their adapters exist. The chat loop and helpers
// import getProvider, never the concrete classes — that's the adapter contract.
//
// A single instance per provider id is cached: providers are stateless aside
// from their SDK clients, and reusing keeps connection pools warm.
//
// Provider/model registry and validation live in registry.ts so tests and UI
// can import them without constructing concrete SDK clients.
// =============================================================================

const cache = new Map<ProviderId, ProviderAdapter>();

export function getProvider(id: ProviderId): ProviderAdapter {
  if (!isProviderAvailable(id)) {
    throw new Error(
      `Provider ${PROVIDER_LABELS[id]} ainda não está disponível. Implemente o adapter e configure as credenciais antes de executar este provider.`,
    );
  }

  const existing = cache.get(id);
  if (existing) return existing;

  let provider: ProviderAdapter;
  switch (id) {
    case "anthropic":
      provider = new AnthropicProvider();
      break;
    case "ollama":
    case "vertex":
      throw new Error(`Provider ${PROVIDER_LABELS[id]} está registrado, mas não tem adapter.`);
    case "bedrock":
      provider = new BedrockProvider();
      break;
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
export type {
  ChatProvider,
  ChatTurnHandle,
  ChatTurnInput,
  ProviderAdapter,
  ProviderAssistantMessage,
  ProviderCapabilities,
  ProviderContentBlockParam,
  ProviderId,
  ProviderMessageParam,
  ProviderRequest,
  ProviderStreamEvent,
  ProviderSystemBlock,
  ProviderToolDefinition,
  ProviderTurn,
  ProviderUsage,
} from "./types";
