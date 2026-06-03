import type { ProviderCapabilities, ProviderId } from "./types";

// =============================================================================
// Provider registry.
//
// This module is intentionally provider-class-free. UI, validation, tests, and
// model resolution can import it without constructing SDK clients. Concrete
// adapters stay behind getProvider() in index.ts.
// =============================================================================

// Default model per provider. Used when neither the Task nor its Initiative
// pick a model explicitly. Anthropic default mirrors plan D7e.
export function getDefaultModel(providerId: ProviderId): string {
  switch (providerId) {
    case "anthropic":
      return "claude-sonnet-4-6";
    case "ollama":
      return "qwen2.5:7b";
    case "bedrock":
      return "bedrock/claude-sonnet";
    case "vertex":
      return "vertex/gemini-pro";
  }
}

// Fast/cheap model for one-shot helpers (title generation, summaries). Plan
// D8b: Haiku 4.5 for Anthropic. Future providers expose provider-prefixed
// aliases that adapters will map to deployment-specific model ids.
export function getFastModel(providerId: ProviderId): string {
  switch (providerId) {
    case "anthropic":
      return "claude-haiku-4-5-20251001";
    case "ollama":
      return "qwen2.5:7b";
    case "bedrock":
      return "bedrock/claude-haiku";
    case "vertex":
      return "vertex/gemini-flash";
  }
}

// -----------------------------------------------------------------------------
// Registry — UI-facing labels, availability, capabilities, and model catalogs.
// -----------------------------------------------------------------------------

export const PROVIDER_IDS: ReadonlyArray<ProviderId> = [
  "anthropic",
  "ollama",
  "bedrock",
  "vertex",
];

export function isProviderId(value: string): value is ProviderId {
  return (PROVIDER_IDS as readonly string[]).includes(value);
}

export type ProviderModel = {
  id: string;
  label: string;
  description: string;
};

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  anthropic: "Anthropic",
  ollama: "Ollama",
  bedrock: "AWS Bedrock",
  vertex: "Vertex AI",
};

// Runtime availability — false means the Provider option appears in dropdowns
// but disabled, with an "em breve" hint. Flip a provider to true only after
// its adapter exists and the current deployment has valid credentials.
export const PROVIDER_AVAILABLE: Record<ProviderId, boolean> = {
  anthropic: true,
  ollama: false,
  bedrock: false,
  vertex: false,
};

export const PROVIDER_CAPABILITIES: Record<ProviderId, ProviderCapabilities> = {
  anthropic: {
    promptCaching: true,
    filesApi: true,
    webSearch: true,
    prefilling: true,
    parallelToolUse: true,
  },
  ollama: {
    promptCaching: false,
    filesApi: false,
    webSearch: false,
    prefilling: false,
    parallelToolUse: false,
  },
  bedrock: {
    promptCaching: false,
    filesApi: false,
    webSearch: false,
    prefilling: false,
    parallelToolUse: true,
  },
  vertex: {
    promptCaching: false,
    filesApi: false,
    webSearch: false,
    prefilling: false,
    parallelToolUse: true,
  },
};

export const PROVIDER_MODELS: Record<ProviderId, ReadonlyArray<ProviderModel>> = {
  anthropic: [
    {
      id: "claude-sonnet-4-6",
      label: "Sonnet 4.6",
      description: "Padrão — equilibrado entre custo e capacidade",
    },
    {
      id: "claude-opus-4-7",
      label: "Opus 4.7",
      description: "Reasoning-pesado — ~3× mais caro que Sonnet",
    },
    {
      id: "claude-haiku-4-5-20251001",
      label: "Haiku 4.5",
      description: "Rápido e barato — tasks simples",
    },
  ],
  ollama: [
    {
      id: "qwen2.5:7b",
      label: "Qwen 2.5 7B",
      description: "Local/open-source — smoke test planejado",
    },
    {
      id: "llama3.1:8b",
      label: "Llama 3.1 8B",
      description: "Local/open-source — alternativa planejada",
    },
    {
      id: "mistral-nemo:12b",
      label: "Mistral Nemo 12B",
      description: "Local/open-source — alternativa planejada",
    },
  ],
  bedrock: [
    {
      id: "bedrock/claude-sonnet",
      label: "Claude Sonnet via Bedrock",
      description: "Alias planejado — adapter mapeará para o modelId regional",
    },
    {
      id: "bedrock/claude-haiku",
      label: "Claude Haiku via Bedrock",
      description: "Alias planejado — rápido/barato quando disponível",
    },
  ],
  vertex: [
    {
      id: "vertex/gemini-pro",
      label: "Gemini Pro via Vertex",
      description: "Alias planejado — adapter mapeará para o modelo regional",
    },
    {
      id: "vertex/gemini-flash",
      label: "Gemini Flash via Vertex",
      description: "Alias planejado — rápido/barato quando disponível",
    },
  ],
};

export function isProviderAvailable(providerId: ProviderId): boolean {
  return PROVIDER_AVAILABLE[providerId];
}

export function isModelValidForProvider(
  providerId: ProviderId,
  modelId: string | null | undefined,
): boolean {
  if (!modelId) return false;
  return PROVIDER_MODELS[providerId].some((m) => m.id === modelId);
}

// Resolution chain: task → initiative → provider default. When an Initiative
// references a known but currently unavailable provider, fall back to Anthropic
// so schema preparation cannot crash the chat loop before an adapter ships.
export function resolveModel(input: {
  initiative: { preferred_provider: string; default_model: string | null };
  task: { preferred_model: string | null };
}): { provider: ProviderId; model: string } {
  const requestedProvider: ProviderId = isProviderId(input.initiative.preferred_provider)
    ? input.initiative.preferred_provider
    : "anthropic";
  const providerId: ProviderId = isProviderAvailable(requestedProvider)
    ? requestedProvider
    : "anthropic";

  if (isModelValidForProvider(providerId, input.task.preferred_model)) {
    return { provider: providerId, model: input.task.preferred_model as string };
  }
  if (isModelValidForProvider(providerId, input.initiative.default_model)) {
    return { provider: providerId, model: input.initiative.default_model as string };
  }
  return { provider: providerId, model: getDefaultModel(providerId) };
}

export type ProviderModelValidation =
  | { ok: true; provider?: ProviderId; model?: string | null }
  | { ok: false; error: string };

export function validateInitiativeProviderModel(input: {
  provider: unknown;
  model: unknown;
  allowLoose?: boolean;
}): ProviderModelValidation {
  const provider = coerceFormString(input.provider);
  const modelRaw = coerceFormString(input.model);
  const modelIsClear = modelRaw === "";
  const model = modelRaw && !modelIsClear ? modelRaw : null;

  if (!provider && model === null && !modelIsClear) {
    return { ok: true };
  }

  if (!provider) {
    if (!input.allowLoose) {
      return {
        ok: false,
        error: "Selecione um provider antes de escolher um modelo.",
      };
    }
    return modelIsClear ? { ok: true, model: null } : { ok: true, model: model ?? undefined };
  }

  if (!isProviderId(provider)) {
    return { ok: false, error: `Provider inválido: ${provider}` };
  }
  if (!isProviderAvailable(provider)) {
    return {
      ok: false,
      error: `Provider ${PROVIDER_LABELS[provider]} ainda não está disponível.`,
    };
  }

  if (modelIsClear) {
    return { ok: true, provider, model: null };
  }
  if (!model) {
    return { ok: true, provider };
  }
  if (!isModelValidForProvider(provider, model)) {
    return {
      ok: false,
      error: `Modelo ${model} não pertence ao provider ${provider}.`,
    };
  }
  return { ok: true, provider, model };
}

export function validateTaskModel(input: {
  model: unknown;
  lockedProvider: string;
}): ProviderModelValidation {
  const modelRaw = coerceFormString(input.model);
  const modelIsClear = modelRaw === "";

  if (!modelRaw && !modelIsClear) {
    return { ok: true };
  }
  if (modelIsClear) {
    return { ok: true, model: null };
  }

  if (!isProviderId(input.lockedProvider)) {
    return {
      ok: false,
      error: `Provider inválido na iniciativa: ${input.lockedProvider}`,
    };
  }
  if (!isProviderAvailable(input.lockedProvider)) {
    return {
      ok: false,
      error: `Provider ${PROVIDER_LABELS[input.lockedProvider]} ainda não está disponível.`,
    };
  }
  if (!isModelValidForProvider(input.lockedProvider, modelRaw)) {
    return {
      ok: false,
      error: `Modelo ${modelRaw} não pertence ao provider ${input.lockedProvider} da iniciativa.`,
    };
  }
  return { ok: true, model: modelRaw };
}

function coerceFormString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed;
}
