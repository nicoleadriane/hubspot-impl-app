"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getToolPolicy, type ToolPolicy } from "@/lib/claude/tools/policy";

// =============================================================================
// Visual representation of a single tool call (one tool_use + its matching
// tool_result, or in-progress).
//
// 5 states:
//   - "running"          server still executing
//   - "success"          read tool or approved write completed OK
//   - "error"            tool returned is_error
//   - "pending_approval" forced dry-run with a non-expired approval row
//                        → renders [Aprovar] / [Rejeitar] buttons
//   - "expired"          approval row passed its TTL (>10 min)
// =============================================================================

export type ToolCardState =
  | "running"
  | "success"
  | "error"
  | "pending_approval"
  | "expired";

type Props = {
  name: string;
  input: unknown;
  state: ToolCardState;
  result?: unknown;
  durationMs?: number;
  toolPolicy?: ToolPolicy;
  // Required when state === "pending_approval".
  approval?: {
    expiresAt: string;
    targetPortal?: {
      label: string;
      typeLabel: string;
      hubId: string;
      multiplePortals: boolean;
    };
    busy?: boolean;
    onApprove: () => void;
    onReject: () => void;
  };
};

const TONE: Record<
  ToolCardState,
  { titleBg: string; badge: string; label: string; icon: string }
> = {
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
  pending_approval: {
    titleBg: "bg-surface-raised border-b border-b-warning",
    badge: "text-warning",
    label: "aguardando aprovação",
    icon: "⚠",
  },
  expired: {
    titleBg: "bg-surface-raised",
    badge: "text-text-disabled",
    label: "preview expirou",
    icon: "⌛",
  },
};

export function ToolCard({
  name,
  input,
  state,
  result,
  durationMs,
  toolPolicy,
  approval,
}: Props) {
  // Pending-approval and expired cards default to expanded so the preview is
  // visible without an extra click.
  const [expanded, setExpanded] = useState(
    state === "pending_approval" || state === "expired",
  );
  const tone = TONE[state];
  const copy = getToolCopy(name);
  const policy = toolPolicy ?? getToolPolicy(name);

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
          {durationMs != null && state !== "pending_approval" && state !== "expired" && (
            <span>{durationMs}ms</span>
          )}
          <span className={tone.badge}>{tone.label}</span>
          <span>{expanded ? "▾" : "▸"}</span>
        </span>
      </button>

      {expanded && (
        <div className="px-2 py-1 space-y-1 bg-surface">
          {policy && <PolicyLine policy={policy} />}
          <Section label="Input">
            <pre className="whitespace-pre-wrap break-words font-mono text-[10px] max-h-48 overflow-y-auto">
              {formatPayload(input)}
            </pre>
          </Section>
          {result !== undefined && (
            <Section
              label={
                state === "pending_approval" || state === "expired"
                  ? "Pré-visualização"
                  : "Resultado"
              }
            >
              <pre className="whitespace-pre-wrap break-words font-mono text-[10px] max-h-64 overflow-y-auto">
                {formatPayload(result)}
              </pre>
            </Section>
          )}
          {state === "pending_approval" && approval && (
            <div className="pt-2 mt-1 border-t border-t-border-dark space-y-2">
              {approval.targetPortal && (
                <div className="border border-warning bg-bg px-2 py-1 text-[10px]">
                  <span className="font-bold text-warning">Aplicando em:</span>{" "}
                  <span className="font-bold">{approval.targetPortal.typeLabel}</span>
                  {" · "}
                  {approval.targetPortal.label}
                  {" · Hub ID "}
                  {approval.targetPortal.hubId}
                  {approval.targetPortal.multiplePortals && (
                    <span className="text-text-disabled">
                      {" "}
                      · confirme que este é o ambiente correto
                    </span>
                  )}
                </div>
              )}
              <div className="flex items-center gap-2">
                <Button type="button" onClick={approval.onApprove} disabled={approval.busy}>
                  {approval.busy
                    ? "Executando..."
                    : approval.targetPortal?.multiplePortals
                      ? `${copy.approveLabel} em ${approval.targetPortal.typeLabel}`
                      : copy.approveLabel}
                </Button>
                <Button type="button" onClick={approval.onReject} disabled={approval.busy}>
                  Rejeitar
                </Button>
                <span className="text-[10px] text-text-disabled">
                  expira em {formatExpiresIn(approval.expiresAt)}
                </span>
              </div>
            </div>
          )}
          {state === "expired" && (
            <div className="pt-2 mt-1 border-t border-t-border-dark text-[10px] text-text-disabled">
              Esta pré-visualização passou da janela de 10 minutos. Peça ao Claude
              para refazer e gerar uma nova proposta.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function getToolCopy(name: string): { approveLabel: string } {
  if (name === "update_client_context") {
    return { approveLabel: "Salvar no contexto" };
  }
  return { approveLabel: "Aprovar" };
}

function PolicyLine({ policy }: { policy: ToolPolicy }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 border border-border-dark bg-bg px-2 py-1 text-[10px]">
      <span>
        <span className="text-text-disabled">Tipo:</span>{" "}
        <span className="font-bold">{policy.labels.action}</span>
      </span>
      <span>
        <span className="text-text-disabled">Alvo:</span>{" "}
        <span className="font-bold">{policy.labels.target}</span>
      </span>
      <span>
        <span className="text-text-disabled">Risco:</span>{" "}
        <span className={`font-bold ${riskClass(policy.riskLevel)}`}>
          {policy.labels.risk}
        </span>
      </span>
      <span>
        <span className="text-text-disabled">Aprovação:</span>{" "}
        <span className="font-bold">{policy.labels.approval}</span>
      </span>
      {policy.isBulk && <span className="text-warning font-bold">bulk</span>}
      {policy.isDestructive && <span className="text-warning font-bold">destrutiva</span>}
    </div>
  );
}

function riskClass(risk: ToolPolicy["riskLevel"]): string {
  switch (risk) {
    case "high":
      return "text-warning";
    case "medium":
      return "text-warning";
    case "low":
      return "text-success";
  }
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

function formatExpiresIn(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "agora";
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  if (minutes <= 0) return `${seconds}s`;
  return `${minutes}min`;
}
