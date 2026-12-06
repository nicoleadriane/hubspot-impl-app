"use client";

import { useState, useTransition } from "react";
import { updateTaskStatusAction } from "../actions";

const TASK_STATUSES = [
  { value: "open", label: "Aberta" },
  { value: "in_progress", label: "Em andamento" },
  { value: "done", label: "Concluída" },
  { value: "archived", label: "Arquivada" },
] as const;

const STATUS_TONE: Record<TaskStatus, string> = {
  open: "bg-surface text-text-primary",
  in_progress: "bg-accent-soft text-accent-soft-text",
  done: "bg-success-soft text-success",
  archived: "bg-surface-raised text-text-muted",
};

type TaskStatus = (typeof TASK_STATUSES)[number]["value"];

export function TaskStatusSelector({
  workspaceId,
  taskId,
  currentStatus,
}: {
  workspaceId: string;
  taskId: string;
  currentStatus: string;
}) {
  const initialValue = isTaskStatus(currentStatus) ? currentStatus : "open";
  const [value, setValue] = useState(initialValue);
  const [committedValue, setCommittedValue] = useState(initialValue);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    if (!isTaskStatus(next) || next === value) return;

    setValue(next);
    setError(null);
    startTransition(async () => {
      const result = await updateTaskStatusAction({
        workspaceId,
        taskId,
        status: next,
      });
      if (result.ok) {
        setCommittedValue(next);
        return;
      }
      setError(result.error ?? "Falha ao atualizar.");
      setValue(committedValue);
    });
  }

  return (
    <div className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-border bg-surface-raised/60 py-0.5 pl-3 pr-1 text-[13px]">
      <span className="text-text-muted">Status:</span>
      <select
        value={value}
        onChange={onChange}
        disabled={pending}
        className={`h-7 rounded-full border-0 py-0 pl-2.5 pr-7 font-semibold ${STATUS_TONE[value]}`}
      >
        {TASK_STATUSES.map((status) => (
          <option key={status.value} value={status.value}>
            {status.label}
          </option>
        ))}
      </select>
      {error && <span className="basis-full pl-1 text-xs text-danger">{error}</span>}
    </div>
  );
}

function isTaskStatus(value: string): value is (typeof TASK_STATUSES)[number]["value"] {
  return TASK_STATUSES.some((status) => status.value === value);
}
