import Anthropic from "@anthropic-ai/sdk";
import {
  applyMessageHistoryCacheMarker,
  applySystemPromptCacheMarkers,
  applyToolsCacheMarker,
} from "../cache-control";
import { computeCostMicroUsd } from "../pricing";
import type {
  ProviderAdapter,
  ProviderCapabilities,
  ProviderRequest,
  ProviderTurn,
} from "./types";

// =============================================================================
// AnthropicProvider — owns the raw @anthropic-ai/sdk client plus all
// Anthropic-specific concerns: cache markers (M1-M4), beta headers for the
// Files API, and the hosted web_search tool that Anthropic runs server-side.
//
// Caching is intentionally an implementation detail (plan D-PV2). Callers
// pass a neutral SystemPromptBlock[]; the provider applies cache_control
// before forwarding to the SDK. Non-Anthropic providers ignore the markers
// entirely — they don't have an equivalent.
// =============================================================================

// Anthropic beta headers in v1. Files API for PDF document blocks. Web search
// (web_search_20250305) is GA and needs no header.
const ANTHROPIC_BETAS = ["files-api-2025-04-14"] as const;

// Hosted web_search tool injected on every turn for Anthropic workspaces.
// max_uses caps per-request cost; persona guidance keeps usage targeted.
const WEB_SEARCH_TOOL: Anthropic.Messages.WebSearchTool20250305 = {
  type: "web_search_20250305",
  name: "web_search",
  max_uses: 5,
};

const CAPABILITIES: ProviderCapabilities = {
  promptCaching: true,
  filesApi: true,
  webSearch: true,
  prefilling: true,
  parallelToolUse: true,
};

export class AnthropicProvider implements ProviderAdapter {
  readonly id = "anthropic" as const;
  readonly capabilities = CAPABILITIES;

  private readonly client: Anthropic;

  constructor(client?: Anthropic) {
    // Tests can inject a stub; production reads ANTHROPIC_API_KEY from env.
    // Constructor does not throw on missing key — first API call does.
    this.client = client ?? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }

  streamChatTurn(input: ProviderRequest): ProviderTurn {
    const { system, tools, messages, betas } = this.prepareRequest(input);

    const stream = this.client.messages.stream(
      {
        model: input.model,
        max_tokens: input.maxTokens,
        system,
        tools,
        messages,
        ...(input.stopSequences ? { stop_sequences: input.stopSequences } : {}),
      },
      { headers: { "anthropic-beta": betas } },
    );

    return {
      events: stream,
      finalMessage: () => stream.finalMessage(),
    };
  }

  async createMessage(input: ProviderRequest): Promise<Anthropic.Messages.Message> {
    const { system, tools, messages, betas } = this.prepareRequest(input);

    return this.client.messages.create(
      {
        model: input.model,
        max_tokens: input.maxTokens,
        system,
        tools,
        messages,
        ...(input.stopSequences ? { stop_sequences: input.stopSequences } : {}),
      },
      { headers: { "anthropic-beta": betas } },
    );
  }

  computeCostMicroUsd(model: string, usage: Anthropic.Messages.Usage): number {
    return computeCostMicroUsd(model, {
      input_tokens: usage.input_tokens ?? 0,
      output_tokens: usage.output_tokens ?? 0,
      cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0,
      cache_read_input_tokens: usage.cache_read_input_tokens ?? 0,
    });
  }

  // Bundles all Anthropic-specific transformations (cache markers, web_search
  // injection, beta headers) so streamChatTurn and createMessage share one
  // path. Returns SDK-ready params.
  private prepareRequest(input: ProviderRequest) {
    const system = applySystemPromptCacheMarkers(input.systemBlocks);

    const localTools = input.tools ?? [];
    const toolsWithSearch: Anthropic.Messages.ToolUnion[] = [
      ...localTools,
      WEB_SEARCH_TOOL,
    ];
    const tools = applyToolsCacheMarker(toolsWithSearch);

    const messages = applyMessageHistoryCacheMarker(input.messages);

    return {
      system,
      tools,
      messages,
      betas: ANTHROPIC_BETAS.join(","),
    };
  }
}
