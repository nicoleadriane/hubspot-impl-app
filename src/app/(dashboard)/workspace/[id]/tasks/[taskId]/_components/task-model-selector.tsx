"use client";

import { useState, useTransition } from "react";
import { updateTaskModelAction } from "../actions";
import {
  PROVIDER_LABELS,
  PROVIDER_MODELS,
  isProviderId,
  type ProviderId,
} from "@/lib/claude/providers";

// Inline dropdown for switching a Task's model mid-conversation. Lives in the
// chat header next to the status badge. Empty value = clear the override, so
// resolution falls back to Initiative.default_model. Switching within the
// same provider (e.g., Sonnet ↔ Opus) is clean — the next user turn uses the
// new model and Anthropic builds a fresh cache slot for it; the prior turns
// remain valid history regardless. See ADR 0003 for why per-Task model is
// allowed without persona drift concern within the same provider.
export function TaskModelSelector({
  workspaceId,
  taskId,
  initiativeProvider,
  currentModel,
  initiativeDefaultModel,
}: {
  workspaceId: string;
  taskId: string;
  initiativeProvider: string;
  currentModel: string | null;
  initiativeDefaultModel: string | null;
}) {
  const [value, setValue] = useState<string>(currentModel ?? "");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const providerId: ProviderId = isProviderId(initiativeProvider)
    ? initiativeProvider
    : "anthropic";
  const modelsForProvider = PROVIDER_MODELS[providerId];

  function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    setValue(next);
    setError(null);
    startTransition(async () => {
      const result = await updateTaskModelAction({
        workspaceId,
        taskId,
        model: next,
      });
      if (!result.ok) {
        setError(result.error ?? "Falha ao atualizar.");
        setValue(currentModel ?? ""); // rollback
      }
    });
  }

  return (
    <div className="flex items-center gap-1">
      <span className="text-text-disabled">Modelo:</span>
      <select
        value={value}
        onChange={onChange}
        disabled={pending}
        title={`Provider: ${PROVIDER_LABELS[providerId]}`}
        className="px-1 py-0.5 bg-bg border border-border-darker"
      >
        <option value="">
          Herda iniciativa
          {initiativeDefaultModel ? ` (${labelForId(providerId, initiativeDefaultModel)})` : ""}
        </option>
        {modelsForProvider.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      {error && <span className="text-warning ml-2">{error}</span>}
    </div>
  );
}

function labelForId(providerId: ProviderId, modelId: string): string {
  const match = PROVIDER_MODELS[providerId].find((m) => m.id === modelId);
  return match?.label ?? modelId;
}
