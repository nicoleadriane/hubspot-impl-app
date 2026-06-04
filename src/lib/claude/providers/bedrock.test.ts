import assert from "node:assert/strict";
import test from "node:test";
import {
  BedrockProvider,
  readBedrockRuntimeConfig,
  requireBedrockRuntimeConfig,
  resolveBedrockModelId,
  toBedrockConverseInput,
  toBedrockRuntimeClientConfig,
  type BedrockConverseClient,
  type BedrockConverseInput,
} from "./bedrock.ts";
import type { ProviderRequest } from "./types.ts";

const ENV = {
  AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "test-key",
  AWS_SECRET_ACCESS_KEY: "test-secret",
  BEDROCK_CLAUDE_SONNET_MODEL_ID: "anthropic.claude-sonnet-test-v1:0",
  BEDROCK_CLAUDE_HAIKU_MODEL_ID: "anthropic.claude-haiku-test-v1:0",
};

test("reads Bedrock runtime config without touching AWS", () => {
  assert.deepEqual(readBedrockRuntimeConfig(ENV), {
    ok: true,
    region: "us-east-1",
    credentialSource: "env",
    modelIds: {
      "bedrock/claude-sonnet": "anthropic.claude-sonnet-test-v1:0",
      "bedrock/claude-haiku": "anthropic.claude-haiku-test-v1:0",
    },
    warnings: [],
  });

  assert.deepEqual(readBedrockRuntimeConfig({}), {
    ok: false,
    missing: [
      "AWS_REGION",
      "BEDROCK_CLAUDE_SONNET_MODEL_ID",
      "BEDROCK_CLAUDE_HAIKU_MODEL_ID",
    ],
    warnings: [
      "Nenhuma credencial AWS explícita detectada; o runtime dependerá da default credential chain.",
    ],
  });
});

test("resolves Bedrock model aliases from env vars", () => {
  assert.equal(
    resolveBedrockModelId("bedrock/claude-sonnet", ENV),
    "anthropic.claude-sonnet-test-v1:0",
  );
  assert.throws(
    () => resolveBedrockModelId("bedrock/not-real", ENV),
    /Modelo Bedrock não registrado/,
  );
  assert.throws(
    () => resolveBedrockModelId("bedrock/claude-haiku", {}),
    /Configure BEDROCK_CLAUDE_HAIKU_MODEL_ID/,
  );
});

test("builds AWS BedrockRuntimeClient config from validated env", () => {
  const runtimeConfig = requireBedrockRuntimeConfig({
    ...ENV,
    AWS_SESSION_TOKEN: "test-session",
  });

  assert.deepEqual(
    toBedrockRuntimeClientConfig(runtimeConfig, {
      ...ENV,
      AWS_SESSION_TOKEN: "test-session",
    }),
    {
      region: "us-east-1",
      credentials: {
        accessKeyId: "test-key",
        secretAccessKey: "test-secret",
        sessionToken: "test-session",
      },
    },
  );
});

test("maps ProviderRequest into Bedrock Converse input", () => {
  const request = buildProviderRequest();

  assert.deepEqual(toBedrockConverseInput(request, "model-id"), {
    modelId: "model-id",
    system: [{ text: "system A" }, { text: "system B" }],
    messages: [
      { role: "user", content: [{ text: "Olá" }] },
      {
        role: "assistant",
        content: [
          {
            toolUse: {
              toolUseId: "toolu_1",
              name: "search_hubspot_objects",
              input: { object_type: "contacts" },
            },
          },
        ],
      },
      {
        role: "user",
        content: [
          {
            toolResult: {
              toolUseId: "toolu_1",
              status: "success",
              content: [{ text: "2 contatos encontrados" }],
            },
          },
        ],
      },
    ],
    inferenceConfig: {
      maxTokens: 512,
      stopSequences: ["\n\nHuman:"],
    },
    toolConfig: {
      tools: [
        {
          toolSpec: {
            name: "search_hubspot_objects",
            description: "Busca CRM",
            inputSchema: { json: { type: "object" } },
          },
        },
      ],
    },
  });
});

test("BedrockProvider uses injected Converse client and maps response back", async () => {
  let captured: BedrockConverseInput | null = null;
  const client: BedrockConverseClient = {
    async converse(input) {
      captured = input;
      return {
        output: {
          message: {
            role: "assistant",
            content: [
              { text: "Resposta Bedrock" },
              {
                toolUse: {
                  toolUseId: "toolu_next",
                  name: "list_hubspot_properties",
                  input: { object_type: "contacts" },
                },
              },
            ],
          },
        },
        stopReason: "tool_use",
        usage: { inputTokens: 10, outputTokens: 5 },
      };
    },
  };

  const provider = new BedrockProvider({ client, env: ENV });
  const message = await provider.createMessage(buildProviderRequest());

  assert.equal(captured?.modelId, "anthropic.claude-sonnet-test-v1:0");
  assert.equal(message.model, "bedrock/claude-sonnet");
  assert.equal(message.stop_reason, "tool_use");
  assert.deepEqual(message.usage, { input_tokens: 10, output_tokens: 5 });
  assert.deepEqual(message.content, [
    { type: "text", text: "Resposta Bedrock" },
    {
      type: "tool_use",
      id: "toolu_next",
      name: "list_hubspot_properties",
      input: { object_type: "contacts" },
    },
  ]);
  assert.equal(provider.computeCostMicroUsd("bedrock/claude-sonnet", message.usage), 0);

  const streamed = provider.streamChatTurn(buildProviderRequest());
  assert.deepEqual(await streamed.finalMessage(), message);
});

test("BedrockProvider reports missing runtime config before execution", async () => {
  const provider = new BedrockProvider({ env: {} });

  await assert.rejects(
    () => provider.createMessage(buildProviderRequest()),
    /Configuração Bedrock incompleta/,
  );
});

function buildProviderRequest(): ProviderRequest {
  return {
    model: "bedrock/claude-sonnet",
    systemBlocks: [
      { type: "text", text: "system A" },
      { type: "text", text: "system B" },
    ],
    maxTokens: 512,
    stopSequences: ["\n\nHuman:"],
    tools: [
      {
        name: "search_hubspot_objects",
        description: "Busca CRM",
        input_schema: { type: "object" },
      },
    ],
    messages: [
      { role: "user", content: "Olá" },
      {
        role: "assistant",
        content: [
          {
            type: "tool_use",
            id: "toolu_1",
            name: "search_hubspot_objects",
            input: { object_type: "contacts" },
          },
        ],
      },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_1",
            content: "2 contatos encontrados",
          },
        ],
      },
    ],
  };
}
