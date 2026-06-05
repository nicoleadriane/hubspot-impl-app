import {
  readBedrockRuntimeConfig,
  resolveBedrockModelId,
  type BedrockEnv,
  type BedrockModelAlias,
} from "./bedrock.ts";
import type { ProviderAssistantMessage, ProviderRequest } from "./types.ts";

export const DEFAULT_BEDROCK_SMOKE_MODEL: BedrockModelAlias = "bedrock/claude-haiku";
export const DEFAULT_BEDROCK_SMOKE_PROMPT = "Responda exatamente: ok";

export type BedrockSmokeConfigSummary =
  | {
      ok: true;
      model: BedrockModelAlias;
      modelId: string;
      region: string;
      credentialSource: string;
      warnings: string[];
    }
  | {
      ok: false;
      missing: string[];
      warnings: string[];
    };

export function buildBedrockSmokeRequest(input: {
  model?: BedrockModelAlias;
  prompt?: string;
} = {}): ProviderRequest {
  const model = input.model ?? DEFAULT_BEDROCK_SMOKE_MODEL;
  const prompt = input.prompt ?? DEFAULT_BEDROCK_SMOKE_PROMPT;

  return {
    model,
    maxTokens: 64,
    systemBlocks: [
      {
        type: "text",
        text: [
          "Você é um smoke test técnico do AWS Bedrock.",
          "Responda de forma mínima para validar conectividade.",
        ].join(" "),
      },
    ],
    messages: [{ role: "user", content: prompt }],
  };
}

export function summarizeBedrockSmokeConfig(
  env: BedrockEnv,
  model: BedrockModelAlias = DEFAULT_BEDROCK_SMOKE_MODEL,
): BedrockSmokeConfigSummary {
  const config = readBedrockRuntimeConfig(env);
  if (!config.ok) return config;

  return {
    ok: true,
    model,
    modelId: resolveBedrockModelId(model, env),
    region: config.region,
    credentialSource: config.credentialSource,
    warnings: config.warnings,
  };
}

export function extractAssistantText(message: ProviderAssistantMessage): string {
  return message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("")
    .trim();
}
