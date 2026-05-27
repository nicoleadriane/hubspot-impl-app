import assert from "node:assert/strict";
import test from "node:test";
import { normalizeGfmTables } from "./normalize-gfm-tables.ts";

test("leaves valid GFM tables unchanged", () => {
  const markdown = [
    "| Curso | Nome | Status |",
    "|---|---|---|",
    "| ALTL | **AI Literacy** | Ativo |",
    "| MATH | Math 101 | Ativo |",
  ].join("\n");

  assert.equal(normalizeGfmTables(markdown), markdown);
});

test("splits concatenated rows with duplicated boundary pipes", () => {
  const markdown = [
    "| Curso | Nome | Status |",
    "|---|---|---|",
    "| ALTL (USC) | **AI Literacy** | Ativo | | MATH | Math 101 | Pausado |",
  ].join("\n");

  assert.equal(
    normalizeGfmTables(markdown),
    [
      "| Curso | Nome | Status |",
      "|---|---|---|",
      "| ALTL (USC) | **AI Literacy** | Ativo |",
      "| MATH | Math 101 | Pausado |",
    ].join("\n"),
  );
});

test("splits concatenated rows without duplicated boundary pipes", () => {
  const markdown = [
    "| Curso | Nome | Status |",
    "|---|---|---|",
    "| ALTL | AI Literacy | Ativo | MATH | Math 101 | Pausado |",
  ].join("\n");

  assert.equal(
    normalizeGfmTables(markdown),
    [
      "| Curso | Nome | Status |",
      "|---|---|---|",
      "| ALTL | AI Literacy | Ativo |",
      "| MATH | Math 101 | Pausado |",
    ].join("\n"),
  );
});

test("preserves empty cells inside repaired rows", () => {
  const markdown = [
    "| Curso | Nome | Status |",
    "|---|---|---|",
    "| ALTL |  | Ativo | | MATH | Math 101 |  |",
  ].join("\n");

  assert.equal(
    normalizeGfmTables(markdown),
    [
      "| Curso | Nome | Status |",
      "|---|---|---|",
      "| ALTL |  | Ativo |",
      "| MATH | Math 101 |  |",
    ].join("\n"),
  );
});

test("does not rewrite fenced code blocks", () => {
  const markdown = [
    "```md",
    "| Curso | Nome | Status |",
    "|---|---|---|",
    "| ALTL | AI Literacy | Ativo | | MATH | Math 101 | Pausado |",
    "```",
  ].join("\n");

  assert.equal(normalizeGfmTables(markdown), markdown);
});
