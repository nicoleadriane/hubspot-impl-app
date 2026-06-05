import { timingSafeEqual } from "node:crypto";
import { BedrockProvider, type BedrockEnv, type BedrockModelAlias } from "./bedrock.ts";
import {
  buildBedrockSmokeRequest,
  extractAssistantText,
  summarizeBedrockSmokeConfig,
} from "./bedrock-smoke.ts";
import type { ProviderAssistantMessage } from "./types.ts";

export const BEDROCK_HEALTH_TOKEN_ENV = "BEDROCK_HEALTH_TOKEN";

export type BedrockHealthAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; code: "not_configured" | "missing_token" | "invalid_token" };

export type BedrockHealthCheckResult =
  | {
      ok: true;
      provider: "bedrock";
      model: BedrockModelAlias;
      modelId: string;
      region: string;
      credentialSource: string;
      stopReason: string | null;
      inputTokens: number;
      outputTokens: number;
      elapsedMs: number;
      responsePreview: string;
      warnings: string[];
    }
  | {
      ok: false;
      provider: "bedrock";
      model: BedrockModelAlias;
      stage: "config" | "invoke" | "empty_response";
      status: 500;
      message: string;
      missing?: string[];
      warnings: string[];
    };

type BedrockHealthProvider = {
  createMessage(input: ReturnType<typeof buildBedrockSmokeRequest>): Promise<ProviderAssistantMessage>;
};

export function verifyBedrockHealthAuth(input: {
  authorizationHeader: string | null;
  env?: BedrockEnv;
}): BedrockHealthAuthResult {
  const configuredToken = input.env?.[BEDROCK_HEALTH_TOKEN_ENV]?.trim();
  if (!configuredToken) {
    return { ok: false, status: 503, code: "not_configured" };
  }

  const suppliedToken = extractBearerToken(input.authorizationHeader);
  if (!suppliedToken) {
    return { ok: false, status: 401, code: "missing_token" };
  }

  if (!constantTimeEqual(configuredToken, suppliedToken)) {
    return { ok: false, status: 401, code: "invalid_token" };
  }

  return { ok: true };
}

export function parseBedrockHealthModel(value: string | null): BedrockModelAlias | null {
  if (!value || value === "sonnet" || value === "bedrock/claude-sonnet") {
    return "bedrock/claude-sonnet";
  }
  if (value === "haiku" || value === "bedrock/claude-haiku") {
    return "bedrock/claude-haiku";
  }
  return null;
}

export async function runBedrockHealthCheck(input: {
  env?: BedrockEnv;
  model?: BedrockModelAlias;
  prompt?: string;
  provider?: BedrockHealthProvider;
} = {}): Promise<BedrockHealthCheckResult> {
  const env = input.env ?? process.env;
  const model = input.model ?? "bedrock/claude-sonnet";
  const config = summarizeBedrockSmokeConfig(env, model);
  if (!config.ok) {
    return {
      ok: false,
      provider: "bedrock",
      model,
      stage: "config",
      status: 500,
      message: "Configuração Bedrock incompleta.",
      missing: config.missing,
      warnings: config.warnings,
    };
  }

  const request = buildBedrockSmokeRequest({
    model,
    prompt: input.prompt ?? "Responda exatamente: ok",
  });
  const provider = input.provider ?? new BedrockProvider({ env });
  const startedAt = Date.now();

  let message: ProviderAssistantMessage;
  try {
    message = await provider.createMessage(request);
  } catch (err) {
    return {
      ok: false,
      provider: "bedrock",
      model,
      stage: "invoke",
      status: 500,
      message: sanitizeBedrockHealthError(err),
      warnings: config.warnings,
    };
  }

  const text = extractAssistantText(message);
  if (!text) {
    return {
      ok: false,
      provider: "bedrock",
      model,
      stage: "empty_response",
      status: 500,
      message: "Bedrock respondeu sem bloco de texto.",
      warnings: config.warnings,
    };
  }

  return {
    ok: true,
    provider: "bedrock",
    model,
    modelId: config.modelId,
    region: config.region,
    credentialSource: config.credentialSource,
    stopReason: message.stop_reason ?? null,
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    elapsedMs: Date.now() - startedAt,
    responsePreview: text.slice(0, 200),
    warnings: config.warnings,
  };
}

export function sanitizeBedrockHealthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/arn:aws:[^\s"]+/g, "[aws-arn-redacted]")
    .replace(/\b\d{12}\b/g, "[aws-account-redacted]")
    .slice(0, 500);
}

function extractBearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
