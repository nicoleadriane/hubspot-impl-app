import { AnthropicProvider } from "./anthropic";
import type { ChatProvider, ProviderId } from "./types";

// =============================================================================
// Provider factory. Today only Anthropic is wired. OllamaProvider lands in
// PR 15; once it exists this switch grows a case. The chat loop and helpers
// import getProvider, never the concrete classes — that's the seam.
//
// A single instance per provider id is cached: providers are stateless aside
// from their SDK clients, and reusing keeps connection pools warm.
//
// This module also owns the provider-and-model registry used by the UI
// (Initiative form, Task form, chat header inline selector) and the chat
// loop's resolution chain — see resolveModel() at the bottom.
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

// Default model per provider. Used when neither the Task nor its Initiative
// pick a model explicitly. Anthropic default mirrors plan D7e.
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

// -----------------------------------------------------------------------------
// Registry — UI-facing labels, availability, and model catalogs per provider.
// Imported by Initiative and Task forms to populate dropdowns. Adding a new
// provider/model: extend PROVIDER_IDS + the maps below.
// -----------------------------------------------------------------------------

export const PROVIDER_IDS: ReadonlyArray<ProviderId> = ["anthropic", "ollama"];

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
};

// Runtime availability — false means the Provider option appears in dropdowns
// but disabled, with an "em breve" hint. Flip Ollama to true when PR 15 lands.
export const PROVIDER_AVAILABLE: Record<ProviderId, boolean> = {
  anthropic: true,
  ollama: false,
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
  // Populated when PR 15 lands. Plan recommends Qwen 2.5 7B, Llama 3.1 8B,
  // Mistral Nemo 12B as initial smoke-test set.
  ollama: [],
};

// True when `modelId` is a known model for `providerId`. Used by the chat-loop
// resolution chain to detect drift (e.g., Task carries 'claude-opus-4-7' but
// its Initiative was switched to Ollama) and fall back silently.
export function isModelValidForProvider(
  providerId: ProviderId,
  modelId: string | null | undefined,
): boolean {
  if (!modelId) return false;
  return PROVIDER_MODELS[providerId].some((m) => m.id === modelId);
}

// Resolution chain: task → initiative → provider default. The result is
// guaranteed to be a known (provider, model) pair. When a Task's
// preferred_model belongs to a different provider than the Initiative
// currently locks, we silently drop the Task override and fall through —
// see ADR 0003 ("Lazy fallback on Initiative provider change").
export function resolveModel(input: {
  initiative: { preferred_provider: string; default_model: string | null };
  task: { preferred_model: string | null };
}): { provider: ProviderId; model: string } {
  const providerId: ProviderId = isProviderId(input.initiative.preferred_provider)
    ? input.initiative.preferred_provider
    : "anthropic";

  if (isModelValidForProvider(providerId, input.task.preferred_model)) {
    return { provider: providerId, model: input.task.preferred_model as string };
  }
  if (isModelValidForProvider(providerId, input.initiative.default_model)) {
    return { provider: providerId, model: input.initiative.default_model as string };
  }
  return { provider: providerId, model: getDefaultModel(providerId) };
}

// -----------------------------------------------------------------------------
// Form-submit validation — single source of truth for "is this (provider, model)
// pair valid?" used by every server action that touches `preferred_provider` or
// a `preferred_model`/`default_model` column. ADR 0003 anchors the rule:
// actions reject explicit typos; the chat-loop `resolveModel` handles silent
// drift across Initiative provider changes.
//
// Two functions, one per call-site shape:
//
//   validateInitiativeProviderModel — Initiative actions; user picks BOTH
//     provider and model in the form. Provider may be patched alone (then any
//     valid model id is accepted later), patched with a matching model, or
//     model patched alone iff `allowLoose` (updateInitiativeAction only —
//     leans on resolveModel's lazy fallback for the resulting drift).
//
//   validateTaskModel — Task actions; provider is FIXED (locked at the
//     Initiative level per ADR 0003). User picks only a model; we validate it
//     belongs to the Initiative's current provider.
//
// Both accept raw FormData entry values (string | File | null | undefined) and
// normalise internally — empty string means "clear this column" and returns
// `{ ok: true, model: null }`. `model: undefined` in the result means "no
// change" (the caller skips the column on patch).
// -----------------------------------------------------------------------------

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

  // Nothing to patch.
  if (!provider && model === null && !modelIsClear) {
    return { ok: true };
  }

  // Model-only patch.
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
  if (!isModelValidForProvider(input.lockedProvider, modelRaw)) {
    return {
      ok: false,
      error: `Modelo ${modelRaw} não pertence ao provider ${input.lockedProvider} da iniciativa.`,
    };
  }
  return { ok: true, model: modelRaw };
}

// Accepts a FormData entry value (or anything else) and returns a trimmed string
// when it's a non-empty string, the empty string when it's an empty string
// (a meaningful "clear" sentinel), or null otherwise (File/null/undefined/etc).
function coerceFormString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed;
}

export type { ChatProvider, ChatTurnInput, ChatTurnHandle, ProviderId, ProviderCapabilities } from "./types";
