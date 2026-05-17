"use client";

import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  CATEGORY_LABEL,
  getAllTemplates,
  type ParameterDef,
  type PromptTemplate,
  type TemplateCategory,
} from "@/lib/claude/prompt-templates";
import { renderPromptTemplateAction } from "./actions";

// =============================================================================
// Templates drawer (D9). Lateral panel triggered by the [📋 Templates] button
// in the chat input.
//
// Click a template:
//   - No parameters → action renders → text dropped into the chat input → drawer closes.
//   - With parameters → inline form. Submit calls the same action → text dropped → drawer closes.
//
// Everything goes through the input (never auto-sent). The user always has
// a chance to edit before hitting Enviar. Template provenance is propagated
// via metadata = { source: "template", template_id: "..." } on the user
// message row (handled in chat-client.tsx, not here).
//
// Win95 aesthetic: 3D raised border, no rounded corners, title bar with [×].
// =============================================================================

export type DrawerContextFile = {
  id: string;
  name: string;
  mime_type: string | null;
};

type Props = {
  open: boolean;
  workspaceId: string;
  contextFiles: DrawerContextFile[];
  onClose: () => void;
  onPick: (rendered: string, templateId: string) => void;
};

const HUBSPOT_OBJECT_OPTIONS: { value: string; label: string }[] = [
  { value: "contacts", label: "contacts" },
  { value: "companies", label: "companies" },
  { value: "deals", label: "deals" },
  { value: "tickets", label: "tickets" },
];

export function TemplatesDrawer({ open, workspaceId, contextFiles, onClose, onPick }: Props) {
  const [selected, setSelected] = useState<PromptTemplate | null>(null);
  const [params, setParams] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const byCategory = useMemo(() => groupByCategory(getAllTemplates()), []);

  const reset = () => {
    setSelected(null);
    setParams({});
    setError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handlePick = (tpl: PromptTemplate) => {
    setError(null);
    if (!tpl.parameters || tpl.parameters.length === 0) {
      submit(tpl, {});
      return;
    }
    setSelected(tpl);
    setParams({});
  };

  const submit = (tpl: PromptTemplate, paramValues: Record<string, string>) => {
    setError(null);
    startTransition(async () => {
      const result = await renderPromptTemplateAction({
        workspaceId,
        templateId: tpl.id,
        params: paramValues,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onPick(result.rendered, result.templateId);
      reset();
    });
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/30"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <aside className="w-full max-w-md h-full bg-surface border-l-2 border-l-border-light shadow-none flex flex-col">
        <header className="flex items-center justify-between px-2 py-1 bg-accent text-accent-text border-b-2 border-b-border-darker">
          <span className="font-bold text-[12px]">📋 Templates</span>
          <button
            type="button"
            onClick={handleClose}
            className="px-2 bg-surface-raised text-text-primary border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark active:border-t-border-dark active:border-l-border-dark active:border-r-border-light active:border-b-border-light"
            aria-label="Fechar"
          >
            ×
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-3 py-3">
          {error && (
            <div className="mb-3 p-2 border border-warning text-warning bg-surface-raised text-[11px]">
              {error}
            </div>
          )}

          {selected ? (
            <ParameterForm
              template={selected}
              values={params}
              onChange={setParams}
              contextFiles={contextFiles}
              pending={pending}
              onCancel={reset}
              onSubmit={() => submit(selected, params)}
            />
          ) : (
            <CategoryList byCategory={byCategory} onPick={handlePick} disabled={pending} />
          )}
        </div>
      </aside>
    </div>
  );
}

function CategoryList({
  byCategory,
  onPick,
  disabled,
}: {
  byCategory: Map<TemplateCategory, PromptTemplate[]>;
  onPick: (tpl: PromptTemplate) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-3">
      {Array.from(byCategory.entries()).map(([cat, items]) => (
        <section key={cat}>
          <h3 className="text-[10px] uppercase tracking-wide text-text-disabled mb-1">
            {CATEGORY_LABEL[cat]}
          </h3>
          <ul className="space-y-1">
            {items.map((tpl) => (
              <li key={tpl.id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(tpl)}
                  className="w-full text-left px-2 py-1 bg-surface-raised border-2 border-t-border-light border-l-border-light border-r-border-dark border-b-border-dark active:border-t-border-dark active:border-l-border-dark active:border-r-border-light active:border-b-border-light disabled:text-text-disabled"
                >
                  <div className="text-[12px] font-bold">{tpl.name}</div>
                  <div className="text-[11px] text-text-disabled mt-0.5">
                    {tpl.description}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ParameterForm({
  template,
  values,
  onChange,
  contextFiles,
  pending,
  onCancel,
  onSubmit,
}: {
  template: PromptTemplate;
  values: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  contextFiles: DrawerContextFile[];
  pending: boolean;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const setValue = (name: string, value: string) => {
    onChange({ ...values, [name]: value });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-3"
    >
      <div>
        <button
          type="button"
          onClick={onCancel}
          className="text-[11px] text-accent underline"
        >
          ← Voltar
        </button>
        <h3 className="text-[13px] font-bold mt-1">{template.name}</h3>
        <p className="text-[11px] text-text-disabled mt-0.5">{template.description}</p>
      </div>

      {(template.parameters ?? []).map((def) => (
        <ParameterField
          key={def.name}
          def={def}
          value={values[def.name] ?? ""}
          onChange={(v) => setValue(def.name, v)}
          contextFiles={contextFiles}
        />
      ))}

      <div className="flex justify-end gap-2 pt-2 border-t border-t-border-dark">
        <Button type="button" onClick={onCancel} disabled={pending}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Renderizando…" : "Inserir no chat"}
        </Button>
      </div>
    </form>
  );
}

function ParameterField({
  def,
  value,
  onChange,
  contextFiles,
}: {
  def: ParameterDef;
  value: string;
  onChange: (v: string) => void;
  contextFiles: DrawerContextFile[];
}) {
  const id = `param-${def.name}`;
  const requiredMark = def.required ? <span className="text-warning"> *</span> : null;
  const inputBase =
    "w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker";

  return (
    <div>
      <label htmlFor={id} className="block text-[11px] font-bold mb-1">
        {def.label}
        {requiredMark}
      </label>
      {def.type === "object_type" ? (
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={def.required}
          className={inputBase}
        >
          <option value="">— escolha —</option>
          {HUBSPOT_OBJECT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : def.type === "context_file_id" ? (
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={def.required}
          className={inputBase}
          disabled={contextFiles.length === 0}
        >
          <option value="">
            {contextFiles.length === 0 ? "— nenhum arquivo no workspace —" : "— escolha —"}
          </option>
          {contextFiles.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      ) : def.type === "number" ? (
        <input
          id={id}
          type="number"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={def.required}
          className={inputBase}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={def.required}
          className={inputBase}
        />
      )}
      {def.helperText && (
        <p className="text-[10px] text-text-disabled mt-0.5">{def.helperText}</p>
      )}
    </div>
  );
}

function groupByCategory(
  templates: readonly PromptTemplate[],
): Map<TemplateCategory, PromptTemplate[]> {
  const order: TemplateCategory[] = ["kickoff", "auditoria", "analise", "migracao"];
  const map = new Map<TemplateCategory, PromptTemplate[]>();
  for (const cat of order) map.set(cat, []);
  for (const tpl of templates) map.get(tpl.category)!.push(tpl);
  for (const list of map.values()) list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  // Drop empty categories so the UI doesn't show bare headers.
  for (const [cat, list] of Array.from(map.entries())) {
    if (list.length === 0) map.delete(cat);
  }
  return map;
}
