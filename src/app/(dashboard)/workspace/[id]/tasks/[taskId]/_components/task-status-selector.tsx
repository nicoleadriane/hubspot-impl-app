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
  open: "bg-yellow-300 text-black border-border-darker",
  in_progress: "bg-orange-500 text-white border-border-darker",
  done: "bg-success text-accent-text border-border-darker",
  archived: "bg-surface text-text-disabled border-border-dark",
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
    <div className="inline-flex items-center gap-1">
      <span className="text-text-disabled">Status:</span>
      <select
        value={value}
        onChange={onChange}
        disabled={pending}
        className={`px-1 py-0.5 border font-bold ${STATUS_TONE[value]}`}
      >
        {TASK_STATUSES.map((status) => (
          <option key={status.value} value={status.value}>
            {status.label}
          </option>
        ))}
      </select>
      {error && <span className="text-warning ml-2">{error}</span>}
    </div>
  );
}

function isTaskStatus(value: string): value is (typeof TASK_STATUSES)[number]["value"] {
  return TASK_STATUSES.some((status) => status.value === value);
}
