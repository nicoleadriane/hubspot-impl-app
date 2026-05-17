import Anthropic from "@anthropic-ai/sdk";

// Single shared Anthropic client. Picks up ANTHROPIC_API_KEY from env.
// The constructor does not throw if the key is missing; the first API
// call does. That deferral keeps module load safe in environments that
// haven't configured the key yet (tests, build steps).
export const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Default model for Task chat. Sonnet 4.6 balances cost, latency, and
// reasoning quality for HubSpot consultancy work. See plan D7e.
export const DEFAULT_MODEL = "claude-sonnet-4-6" as const;

// Fast model for one-shot helpers (title generation, summaries). Haiku
// 4.5 is the cheapest tier with good PT-BR output quality. See plan D8b.
export const FAST_MODEL = "claude-haiku-4-5-20251001" as const;

// Anthropic beta headers required by feature in v1:
//   - "files-api-2025-04-14": Anthropic Files API for PDF document blocks.
// Code execution / container_upload uses a separate tool definition, not
// a header. Web search (web_search_20250305) is GA and needs no header.
export const ANTHROPIC_BETAS = ["files-api-2025-04-14"] as const;
