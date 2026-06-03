import assert from "node:assert/strict";
import test from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { sanitizeAnthropicHistory } from "./sanitize-history.ts";

test("moves delayed tool_result blocks after collapsing old approval turns", () => {
  const history: Anthropic.Messages.MessageParam[] = [
    {
      role: "user",
      content: [{ type: "text", text: "Crie um contato" }],
    },
    {
      role: "assistant",
      content: [
        {
          type: "tool_use",
          id: "toolu_create_contact",
          name: "create_hubspot_object",
          input: {
            object_type: "contacts",
            properties: { email: "batman@robin.com" },
          },
        },
      ],
    },
    {
      role: "user",
      content: [{ type: "text", text: "Aprovado, prossiga." }],
    },
    {
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_create_contact",
          content: "Criado com sucesso",
        },
      ],
    },
    {
      role: "user",
      content: [{ type: "text", text: "Agora crie outro contato" }],
    },
  ];

  const sanitized = sanitizeAnthropicHistory(history);
  const userAfterToolUse = sanitized[2];

  assert.equal(userAfterToolUse.role, "user");
  assert.deepEqual(
    (userAfterToolUse.content as Anthropic.Messages.ContentBlockParam[]).filter(
      (block) => block.type === "tool_result",
    ),
    [
      {
        type: "tool_result",
        tool_use_id: "toolu_create_contact",
        content: "Criado com sucesso",
      },
    ],
  );
});

test("drops obsolete assistant portal guidance from model history", () => {
  const history: Anthropic.Messages.MessageParam[] = [
    {
      role: "user",
      content: [{ type: "text", text: "Crie no portal final 723" }],
    },
    {
      role: "assistant",
      content: [
        {
          type: "text",
          text: "O portal ativo nesta task é fixo e não consigo alternar entre portais. Para criar o contato no portal 24158723, você precisaria abrir uma task/sessão conectada a esse portal específico.",
        },
      ],
    },
    {
      role: "user",
      content: [{ type: "text", text: "Tenta de novo" }],
    },
  ];

  const sanitized = sanitizeAnthropicHistory(history);

  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].role, "user");
  assert.deepEqual(sanitized[0].content, [
    { type: "text", text: "Crie no portal final 723" },
    { type: "text", text: "Tenta de novo" },
  ]);
});
