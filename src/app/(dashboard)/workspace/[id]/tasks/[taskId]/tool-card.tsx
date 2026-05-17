"use client";

import { useState } from "react";

// =============================================================================
// Visual representation of a single tool call (one tool_use + its matching
// tool_result, or in-progress).
//
// PR 6 supports 3 states: "running" (server executing), "success", "error".
// PR 7 will add "pending_approval" (dry-run preview waiting for the user)
// and "expired" (>10min without action).
// =============================================================================

export type ToolCardState = "running" | "success" | "error";

type Props = {
  name: string;
  input: unknown;
  state: ToolCardState;
  result?: unknown;
  durationMs?: number;
};

const TONE: Record<ToolCardState, { titleBg: string; badge: string; label: string; icon: string }> = {
  running: {
    titleBg: "bg-surface-raised",
    badge: "text-text-disabled",
    label: "executando…",
    icon: "⏳",
  },
  success: {
    titleBg: "bg-surface-raised border-b border-b-success",
    badge: "text-success",
    label: "concluída",
    icon: "✓",
  },
  error: {
    titleBg: "bg-surface-raised border-b border-b-warning",
    badge: "text-warning",
    label: "erro",
    icon: "✗",
  },
};

export function ToolCard({ name, input, state, result, durationMs }: Props) {
  const [expanded, setExpanded] = useState(false);
  const tone = TONE[state];

  return (
    <div className="my-1 text-[11px] bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className={`w-full flex items-center justify-between gap-2 px-2 py-1 ${tone.titleBg}`}
      >
        <span className="flex items-center gap-2 truncate">
          <span className={tone.badge} aria-hidden>
            {tone.icon}
          </span>
          <span className="font-mono truncate">{name}</span>
        </span>
        <span className="flex items-center gap-2 text-text-disabled">
          {durationMs != null && <span>{durationMs}ms</span>}
          <span className={tone.badge}>{tone.label}</span>
          <span>{expanded ? "▾" : "▸"}</span>
        </span>
      </button>

      {expanded && (
        <div className="px-2 py-1 space-y-1 bg-surface">
          <Section label="Input">
            <pre className="whitespace-pre-wrap break-words font-mono text-[10px] max-h-48 overflow-y-auto">
              {formatPayload(input)}
            </pre>
          </Section>
          {result !== undefined && (
            <Section label="Resultado">
              <pre className="whitespace-pre-wrap break-words font-mono text-[10px] max-h-64 overflow-y-auto">
                {formatPayload(result)}
              </pre>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] text-text-disabled uppercase tracking-wide">{label}</div>
      {children}
    </div>
  );
}

function formatPayload(payload: unknown): string {
  if (payload == null) return "";
  if (typeof payload === "string") {
    const trimmed = payload.trim();
    // Try to pretty-print if the string looks like JSON.
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        return payload;
      }
    }
    return payload;
  }
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return String(payload);
  }
}
