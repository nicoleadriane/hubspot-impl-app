// =============================================================================
// Per-model pricing rates and cost computation. Lives outside the providers
// (PR 14+) so PR 13's cost-visibility work doesn't depend on the abstraction
// landing first. When the ChatProvider seam arrives, providers may delegate
// to this module or implement provider-specific cost logic.
//
// Rates are USD per 1M tokens. Because of unit alignment
//   (1 token × $X/1M_tokens × 1M micro_USD/USD == X micro_USD per token)
// we can compute cost_micro_usd by direct multiplication of token counts
// by the per-1M rate without unit conversion. Postgres stores the result
// in numeric(20, 6) — micro-USD precision with no fractional rounding.
//
// Source: Anthropic public pricing snapshot, May 2026. Cache modifiers
// per plan D7d: 5-min ephemeral write = 1.25× base input; cache read =
// 0.1× base input. Update this table when Anthropic publishes new rates.
// =============================================================================

export type ModelRate = {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheRead: number;
};

const ANTHROPIC_RATES: Record<string, ModelRate> = {
  "claude-sonnet-4-6": {
    input: 3.0,
    output: 15.0,
    cacheWrite5m: 3.75,
    cacheRead: 0.3,
  },
  "claude-haiku-4-5-20251001": {
    input: 1.0,
    output: 5.0,
    cacheWrite5m: 1.25,
    cacheRead: 0.1,
  },
};

// Self-hosted Ollama (and any other provider for which we don't pay per
// token) gets zero across the board. The persisted row is still useful for
// token-volume comparisons across providers.
const ZERO_RATE: ModelRate = {
  input: 0,
  output: 0,
  cacheWrite5m: 0,
  cacheRead: 0,
};

export function getModelRate(model: string): ModelRate {
  const direct = ANTHROPIC_RATES[model];
  if (direct) return direct;
  if (model.startsWith("claude-")) {
    // Unknown Claude SKU (model updated upstream before this table did).
    // Fall back to Sonnet 4.6 rate — conservative for cost estimation,
    // and a console warning is enough operational signal here.
    console.warn(`[pricing] Unknown Claude model: ${model}. Using Sonnet 4.6 rates.`);
    return ANTHROPIC_RATES["claude-sonnet-4-6"];
  }
  return ZERO_RATE;
}

export type UsageTokens = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens: number;
  cache_read_input_tokens: number;
};

export function computeCostMicroUsd(model: string, usage: UsageTokens): number {
  const rate = getModelRate(model);
  return (
    usage.input_tokens * rate.input +
    usage.output_tokens * rate.output +
    usage.cache_creation_input_tokens * rate.cacheWrite5m +
    usage.cache_read_input_tokens * rate.cacheRead
  );
}
