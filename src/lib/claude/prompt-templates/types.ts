// =============================================================================
// Prompt templates (D9). Code-only in v1: one file per template under
// `prompt-templates/`, aggregator in `index.ts`. Versioned in git, no DB.
//
// Substitution is Mustache server-side; rendered body is what gets persisted
// in `messages` (audit-friendly). The UI inserts the rendered body into the
// chat input for the user to edit before sending — templates accelerate
// composition, not autonomous execution.
//
// Auto-variables (always available, no parameter needed):
//   {{client_name}}, {{hub_domain}}, {{today}}, {{user_name}}
// =============================================================================

export type TemplateCategory = "auditoria" | "migracao" | "analise" | "kickoff";

export type ParameterType = "text" | "number" | "object_type" | "context_file_id";

export type ParameterDef = {
  name: string;
  label: string;
  type: ParameterType;
  required: boolean;
  helperText?: string;
};

export type PromptTemplate = {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  body: string;
  parameters?: ParameterDef[];
  prefill?: string;
  stop_sequences?: string[];
};

export const CATEGORY_LABEL: Record<TemplateCategory, string> = {
  auditoria: "Auditoria",
  migracao: "Migração",
  analise: "Análise",
  kickoff: "Kickoff",
};
