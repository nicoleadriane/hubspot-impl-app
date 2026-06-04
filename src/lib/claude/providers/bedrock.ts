import type {
  ProviderAdapter,
  ProviderAssistantMessage,
  ProviderCapabilities,
  ProviderContentBlockParam,
  ProviderMessageParam,
  ProviderRequest,
  ProviderStreamEvent,
  ProviderTurn,
} from "./types.ts";
import { PROVIDER_CAPABILITIES } from "./registry.ts";

// =============================================================================
// BedrockProvider skeleton.
//
// This adapter intentionally does not import the AWS SDK yet. It defines the
// app-side Bedrock runtime contract and accepts an injected Converse client so
// tests can validate request/response translation without network credentials.
// The next slice wires @aws-sdk/client-bedrock-runtime into this interface.
// =============================================================================

export const BEDROCK_MODEL_ID_ENV = {
  "bedrock/claude-sonnet": "BEDROCK_CLAUDE_SONNET_MODEL_ID",
  "bedrock/claude-haiku": "BEDROCK_CLAUDE_HAIKU_MODEL_ID",
} as const;

export type BedrockModelAlias = keyof typeof BEDROCK_MODEL_ID_ENV;

export type BedrockEnv = Record<string, string | undefined>;

export type BedrockRuntimeConfig =
  | {
      ok: true;
      region: string;
      credentialSource: BedrockCredentialSource;
      modelIds: Record<BedrockModelAlias, string>;
      warnings: string[];
    }
  | {
      ok: false;
      missing: string[];
      warnings: string[];
    };

export type BedrockCredentialSource =
  | "env"
  | "profile"
  | "web_identity"
  | "runtime_default_chain";

export type BedrockConverseClient = {
  converse(input: BedrockConverseInput): Promise<BedrockConverseResponse>;
};

export type BedrockConverseInput = {
  modelId: string;
  system?: Array<{ text: string }>;
  messages: BedrockMessage[];
  inferenceConfig: {
    maxTokens: number;
    stopSequences?: string[];
  };
  toolConfig?: {
    tools: BedrockTool[];
  };
};

export type BedrockMessage = {
  role: "user" | "assistant";
  content: BedrockContentBlock[];
};

export type BedrockContentBlock =
  | { text: string }
  | { toolUse: { toolUseId: string; name: string; input: unknown } }
  | {
      toolResult: {
        toolUseId: string;
        status?: "success" | "error";
        content: Array<{ text: string }>;
      };
    };

export type BedrockTool = {
  toolSpec: {
    name: string;
    description?: string;
    inputSchema: { json: unknown };
  };
};

export type BedrockConverseResponse = {
  output?: {
    message?: {
      role?: "assistant";
      content?: BedrockResponseContentBlock[];
    };
  };
  stopReason?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
};

export type BedrockResponseContentBlock =
  | { text: string }
  | { toolUse: { toolUseId: string; name: string; input: unknown } };

const CAPABILITIES: ProviderCapabilities = PROVIDER_CAPABILITIES.bedrock;

export class BedrockProvider implements ProviderAdapter {
  readonly id = "bedrock" as const;
  readonly capabilities = CAPABILITIES;

  private readonly client: BedrockConverseClient | null;
  private readonly env: BedrockEnv;

  constructor(options: { client?: BedrockConverseClient; env?: BedrockEnv } = {}) {
    this.client = options.client ?? null;
    this.env = options.env ?? process.env;
  }

  streamChatTurn(input: ProviderRequest): ProviderTurn {
    const finalMessage = this.createMessage(input);

    return {
      events: emptyProviderEvents(),
      finalMessage: () => finalMessage,
    };
  }

  async createMessage(input: ProviderRequest): Promise<ProviderAssistantMessage> {
    if (!this.client) {
      throw new Error(
        "BedrockProvider ainda não tem cliente AWS configurado. Injete um BedrockConverseClient ou implemente a fatia de AWS SDK antes de ativar Bedrock.",
      );
    }

    const modelId = resolveBedrockModelId(input.model, this.env);
    const response = await this.client.converse(toBedrockConverseInput(input, modelId));
    return fromBedrockConverseResponse(response, input.model);
  }

  computeCostMicroUsd(): number {
    // Pricing depends on the concrete Bedrock modelId + region. Keep zero
    // while the provider is unavailable; wire a regional pricing table before
    // flipping PROVIDER_AVAILABLE.bedrock to true.
    return 0;
  }
}

export function readBedrockRuntimeConfig(env: BedrockEnv = process.env): BedrockRuntimeConfig {
  const missing: string[] = [];
  const warnings: string[] = [];
  const region = firstPresent(env.BEDROCK_AWS_REGION, env.AWS_REGION, env.AWS_DEFAULT_REGION);

  if (!region) missing.push("AWS_REGION");

  const modelIds = {} as Record<BedrockModelAlias, string>;
  for (const [alias, envName] of Object.entries(BEDROCK_MODEL_ID_ENV) as Array<
    [BedrockModelAlias, string]
  >) {
    const value = env[envName]?.trim();
    if (!value) {
      missing.push(envName);
    } else {
      modelIds[alias] = value;
    }
  }

  const credentialSource = detectCredentialSource(env);
  if (credentialSource === "runtime_default_chain") {
    warnings.push(
      "Nenhuma credencial AWS explícita detectada; o runtime dependerá da default credential chain.",
    );
  }

  if (missing.length > 0) {
    return { ok: false, missing, warnings };
  }

  return {
    ok: true,
    region: region as string,
    credentialSource,
    modelIds,
    warnings,
  };
}

export function resolveBedrockModelId(model: string, env: BedrockEnv = process.env): string {
  if (!isBedrockModelAlias(model)) {
    throw new Error(`Modelo Bedrock não registrado: ${model}`);
  }

  const envName = BEDROCK_MODEL_ID_ENV[model];
  const modelId = env[envName]?.trim();
  if (!modelId) {
    throw new Error(`Configure ${envName} para usar ${model}.`);
  }

  return modelId;
}

export function toBedrockConverseInput(
  input: ProviderRequest,
  modelId: string,
): BedrockConverseInput {
  return {
    modelId,
    system: input.systemBlocks.map((block) => ({ text: block.text })),
    messages: input.messages.map(toBedrockMessage),
    inferenceConfig: {
      maxTokens: input.maxTokens,
      ...(input.stopSequences ? { stopSequences: input.stopSequences } : {}),
    },
    ...(input.tools && input.tools.length > 0
      ? { toolConfig: { tools: input.tools.map(toBedrockTool) } }
      : {}),
  };
}

export function fromBedrockConverseResponse(
  response: BedrockConverseResponse,
  model: string,
): ProviderAssistantMessage {
  const content = (response.output?.message?.content ?? []).map(toProviderContentBlock);
  const usage = {
    input_tokens: response.usage?.inputTokens ?? 0,
    output_tokens: response.usage?.outputTokens ?? 0,
  };

  return {
    id: "bedrock_message",
    type: "message",
    role: "assistant",
    content,
    model,
    stop_reason: mapStopReason(response.stopReason),
    stop_sequence: null,
    usage,
  } as ProviderAssistantMessage;
}

function toBedrockMessage(message: ProviderMessageParam): BedrockMessage {
  if (message.role !== "user" && message.role !== "assistant") {
    throw new Error(`BedrockProvider não suporta role: ${String(message.role)}`);
  }

  return {
    role: message.role,
    content: toBedrockContentBlocks(message.content),
  };
}

function toBedrockContentBlocks(content: ProviderMessageParam["content"]): BedrockContentBlock[] {
  if (typeof content === "string") {
    return content ? [{ text: content }] : [];
  }

  const output: BedrockContentBlock[] = [];
  for (const block of content) {
    switch (block.type) {
      case "text":
        if (block.text) output.push({ text: block.text });
        break;
      case "tool_use":
        output.push({
          toolUse: {
            toolUseId: block.id,
            name: block.name,
            input: block.input,
          },
        });
        break;
      case "tool_result":
        output.push({
          toolResult: {
            toolUseId: block.tool_use_id,
            status: block.is_error ? "error" : "success",
            content: [{ text: renderToolResultContent(block.content) }],
          },
        });
        break;
      default:
        throw new Error(
          `BedrockProvider ainda não suporta bloco de mensagem do tipo "${block.type}".`,
        );
    }
  }
  return output;
}

function toBedrockTool(tool: {
  name: string;
  description?: string;
  input_schema: unknown;
}): BedrockTool {
  return {
    toolSpec: {
      name: tool.name,
      description: tool.description,
      inputSchema: { json: tool.input_schema },
    },
  };
}

function toProviderContentBlock(block: BedrockResponseContentBlock): ProviderContentBlockParam {
  if ("text" in block) {
    return { type: "text", text: block.text };
  }

  return {
    type: "tool_use",
    id: block.toolUse.toolUseId,
    name: block.toolUse.name,
    input: block.toolUse.input,
  };
}

function renderToolResultContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "object" && part !== null && "text" in part) {
          const text = (part as { text?: unknown }).text;
          return typeof text === "string" ? text : JSON.stringify(part);
        }
        return JSON.stringify(part);
      })
      .join("\n");
  }
  return JSON.stringify(content);
}

function mapStopReason(reason: string | undefined): ProviderAssistantMessage["stop_reason"] {
  switch (reason) {
    case "end_turn":
    case "tool_use":
    case "max_tokens":
    case "stop_sequence":
      return reason;
    default:
      return "end_turn";
  }
}

function isBedrockModelAlias(model: string): model is BedrockModelAlias {
  return Object.hasOwn(BEDROCK_MODEL_ID_ENV, model);
}

function detectCredentialSource(env: BedrockEnv): BedrockCredentialSource {
  if (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY) return "env";
  if (env.AWS_PROFILE) return "profile";
  if (env.AWS_ROLE_ARN && env.AWS_WEB_IDENTITY_TOKEN_FILE) return "web_identity";
  return "runtime_default_chain";
}

function firstPresent(...values: Array<string | undefined>): string | null {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

async function* emptyProviderEvents(): AsyncIterable<ProviderStreamEvent> {
  // Bedrock streaming arrives in a later slice. Returning an empty iterable
  // keeps the ProviderAdapter contract satisfied for non-streaming smoke tests.
}
