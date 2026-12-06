import assert from "node:assert/strict";
import test from "node:test";
import { buildTaskKickoffMessage, isTaskKickoff, TASK_KICKOFF_SOURCE } from "./task-kickoff.ts";

test("uses the full scope (description) when present", () => {
  const msg = buildTaskKickoffMessage({
    title: "Contatos de teste",
    description: "Como consultora, quero identificar contatos de teste.\n- Critério 1",
  });
  assert.ok(msg?.includes("Como consultora, quero identificar contatos de teste.\n- Critério 1"));
  assert.ok(!msg?.includes("Contatos de teste\n"));
  assert.ok(msg?.includes("dry-run"));
});

test("falls back to the title when there is no scope", () => {
  const msg = buildTaskKickoffMessage({ title: "Listar pipelines", description: "  " });
  assert.ok(msg?.includes("Listar pipelines"));
});

test("returns null when there is nothing to send", () => {
  assert.equal(buildTaskKickoffMessage({ title: " ", description: null }), null);
});

test("detects kickoff metadata", () => {
  assert.equal(isTaskKickoff({ source: TASK_KICKOFF_SOURCE }), true);
  assert.equal(isTaskKickoff({ source: "template" }), false);
  assert.equal(isTaskKickoff(null), false);
});
