import {
  BedrockRuntimeClient,
  ConverseCommand,
  type BedrockRuntimeClientConfig,
  type ContentBlock,
  type ConverseCommandInput,
  type ConverseCommandOutput,
  type Message,
  type Tool,
} from "@aws-sdk/client-bedrock-runtime";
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
// BedrockProvider.
//
// This adapter maps the app's Anthropic-compatible wire format into Amazon
// Bedrock Converse. The provider remains unavailable in registry.ts until
// credentials, streaming, pricing, and production smoke tests are complete.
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

export type BedrockRuntimeReadyConfig = Extract<BedrockRuntimeConfig, { ok: true }>;

export type BedrockConverseClient = {
  converse(input: BedrockConverseInput): Promise<BedrockConverseResponse>;
};

export type BedrockConverseInput = ConverseCommandInput;
export type BedrockConverseResponse = ConverseCommandOutput;
export type BedrockMessage = Message;
export type BedrockContentBlock = ContentBlock;
export type BedrockTool = Tool;
export type BedrockResponseContentBlock = ContentBlock;
type BedrockToolUseInput = NonNullable<
  Extract<ContentBlock, { toolUse: unknown }>["toolUse"]
>["input"];
type BedrockToolInputSchema = NonNullable<
  Extract<Tool, { toolSpec: unknown }>["toolSpec"]
>["inputSchema"];
type BedrockToolSchemaJson = Extract<BedrockToolInputSchema, { json: unknown }>["json"];

const CAPABILITIES: ProviderCapabilities = PROVIDER_CAPABILITIES.bedrock;

export class AwsBedrockConverseClient implements BedrockConverseClient {
  private readonly runtimeClient: BedrockRuntimeClient;

  constructor(runtimeClient: BedrockRuntimeClient) {
    this.runtimeClient = runtimeClient;
  }

  async converse(input: BedrockConverseInput): Promise<BedrockConverseResponse> {
    return this.runtimeClient.send(new ConverseCommand(input));
  }
}

export class BedrockProvider implements ProviderAdapter {
  readonly id = "bedrock" as const;
  readonly capabilities = CAPABILITIES;

  private readonly client: BedrockConverseClient | null;
  private readonly configurationError: Error | null;
  private readonly env: BedrockEnv;

  constructor(options: { client?: BedrockConverseClient | null; env?: BedrockEnv } = {}) {
    this.env = options.env ?? process.env;

    if ("client" in options) {
      this.client = options.client ?? null;
      this.configurationError = null;
      return;
    }

    const config = readBedrockRuntimeConfig(this.env);
    if (!config.ok) {
      this.client = null;
      this.configurationError = new Error(renderMissingBedrockConfigError(config.missing));
      return;
    }

    this.client = createAwsBedrockConverseClient(this.env, config);
    this.configurationError = null;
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
      throw (
        this.configurationError ??
        new Error("BedrockProvider não tem cliente Converse configurado.")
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

export function createAwsBedrockConverseClient(
  env: BedrockEnv = process.env,
  config: BedrockRuntimeReadyConfig = requireBedrockRuntimeConfig(env),
): BedrockConverseClient {
  return new AwsBedrockConverseClient(
    new BedrockRuntimeClient(toBedrockRuntimeClientConfig(config, env)),
  );
}

export function requireBedrockRuntimeConfig(env: BedrockEnv = process.env): BedrockRuntimeReadyConfig {
  const config = readBedrockRuntimeConfig(env);
  if (!config.ok) {
    throw new Error(renderMissingBedrockConfigError(config.missing));
  }
  return config;
}

export function toBedrockRuntimeClientConfig(
  config: BedrockRuntimeReadyConfig,
  env: BedrockEnv = process.env,
): BedrockRuntimeClientConfig {
  const clientConfig: BedrockRuntimeClientConfig = { region: config.region };
  const accessKeyId = env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY?.trim();
  const sessionToken = env.AWS_SESSION_TOKEN?.trim();

  if (accessKeyId && secretAccessKey) {
    clientConfig.credentials = {
      accessKeyId,
      secretAccessKey,
      ...(sessionToken ? { sessionToken } : {}),
    };
  }

  return clientConfig;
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
  const content = (getBedrockResponseContent(response) ?? []).flatMap((block) => {
    const mapped = toProviderContentBlock(block);
    return mapped ? [mapped] : [];
  });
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
            input: block.input as BedrockToolUseInput,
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
      inputSchema: { json: tool.input_schema as BedrockToolSchemaJson },
    },
  };
}

function toProviderContentBlock(
  block: BedrockResponseContentBlock,
): ProviderContentBlockParam | null {
  if ("text" in block && typeof block.text === "string") {
    return { type: "text", text: block.text };
  }

  if (!("toolUse" in block) || !block.toolUse) return null;

  return {
    type: "tool_use",
    id: block.toolUse.toolUseId ?? "bedrock_tool_use",
    name: block.toolUse.name ?? "unknown_tool",
    input: block.toolUse.input,
  };
}

function getBedrockResponseContent(response: BedrockConverseResponse): ContentBlock[] {
  const output = response.output;
  if (!output || !("message" in output) || !output.message?.content) return [];
  return output.message.content;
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

function renderMissingBedrockConfigError(missing: string[]): string {
  return `Configuração Bedrock incompleta. Configure ${missing.join(", ")} antes de ativar AWS Bedrock.`;
}

async function* emptyProviderEvents(): AsyncIterable<ProviderStreamEvent> {
  // Bedrock streaming arrives in a later slice. Returning an empty iterable
  // keeps the ProviderAdapter contract satisfied for non-streaming smoke tests.
}
