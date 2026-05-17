import Mustache from "mustache";
import { analyzeCsvForImport } from "./analyze-csv-for-import";
import { auditDuplicateContacts } from "./audit-duplicate-contacts";
import { inventoryCustomProperties } from "./inventory-custom-properties";
import { summarizePortal } from "./summarize-portal";
import { kickoffImplementation } from "./kickoff-implementation";
import type { PromptTemplate } from "./types";

export type { PromptTemplate, ParameterDef, ParameterType, TemplateCategory } from "./types";
export { CATEGORY_LABEL } from "./types";

// Auto-variables always available to every template. The drawer merges these
// with user-supplied parameter values before rendering.
export type AutoVars = {
  client_name: string;
  hub_domain: string;
  today: string;
  user_name: string;
};

const ALL_TEMPLATES: readonly PromptTemplate[] = [
  analyzeCsvForImport,
  auditDuplicateContacts,
  inventoryCustomProperties,
  summarizePortal,
  kickoffImplementation,
];

export function getAllTemplates(): readonly PromptTemplate[] {
  return ALL_TEMPLATES;
}

export function findTemplate(id: string): PromptTemplate | undefined {
  return ALL_TEMPLATES.find((t) => t.id === id);
}

// Plaintext rendering — these strings become chat prompts, not HTML. Disabling
// the default HTML escape avoids `&quot;` artefacts when a value contains
// punctuation.
export function renderTemplate(
  template: PromptTemplate,
  view: Record<string, string | number>,
): string {
  return Mustache.render(template.body, view, undefined, {
    escape: (v) => String(v),
  });
}

export function formatToday(d = new Date()): string {
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}
