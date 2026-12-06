"use client";

import { useState } from "react";
import { Check, ChevronDown, CircleAlert, Clock, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, type BadgeTone } from "@/components/ui/badge";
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
  { badge: BadgeTone; label: string; icon: typeof Check; iconClass: string; frame: string; header: string }
> = {
  running: {
    badge: "neutral",
    label: "Executando…",
    icon: LoaderCircle,
    iconClass: "text-text-muted animate-spin",
    frame: "border-border",
    header: "",
  },
  success: {
    badge: "success",
    label: "Concluída",
    icon: Check,
    iconClass: "text-success",
    frame: "border-border",
    header: "",
  },
  error: {
    badge: "danger",
    label: "Erro",
    icon: X,
    iconClass: "text-danger",
    frame: "border-danger/40",
    header: "",
  },
  pending_approval: {
    badge: "accent",
    label: "Aguardando aprovação",
    icon: ShieldCheck,
    iconClass: "text-accent",
    frame: "border-accent/40",
    header: "bg-accent-soft/60",
  },
  expired: {
    badge: "neutral",
    label: "Prévia expirou",
    icon: Clock,
    iconClass: "text-text-muted",
    frame: "border-border",
    header: "",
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
  const Icon = tone.icon;
  const copy = getToolCopy(name);
  const policy = toolPolicy ?? getToolPolicy(name);

  return (
    <div className={`my-1 overflow-hidden rounded-xl border bg-surface text-sm ${tone.frame}`}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-surface-raised/50 ${tone.header}`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon size={16} aria-hidden className={`shrink-0 ${tone.iconClass}`} />
          <span className="truncate font-medium">{humanizeToolName(name)}</span>
          <span className="hidden truncate font-mono text-xs text-text-muted sm:inline">{name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-xs text-text-muted">
          {durationMs != null && state !== "pending_approval" && state !== "expired" && (
            <span>{formatDuration(durationMs)}</span>
          )}
          <Badge tone={tone.badge}>{tone.label}</Badge>
          <ChevronDown
            size={16}
            aria-hidden
            className={`transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </span>
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-border px-3.5 py-3">
          {policy && <PolicyLine policy={policy} />}
          <Section label="Entrada">
            <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-surface-raised p-2.5 font-mono text-xs">
              {formatPayload(input)}
            </pre>
          </Section>
          {result !== undefined && (
            <Section
              label={
                state === "pending_approval" || state === "expired"
                  ? "Prévia (nada foi alterado ainda)"
                  : "Resultado"
              }
            >
              <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-surface-raised p-2.5 font-mono text-xs">
                {formatPayload(result)}
              </pre>
            </Section>
          )}
          {state === "pending_approval" && approval && (
            <div className="space-y-3 border-t border-border pt-3">
              {approval.targetPortal && (
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-text-primary">
                  <CircleAlert size={16} aria-hidden className="shrink-0 text-warning" />
                  <span className="font-semibold text-warning">Aplicando em:</span>
                  <span className="font-semibold">{approval.targetPortal.typeLabel}</span>
                  <span>· {approval.targetPortal.label}</span>
                  <span className="font-mono text-xs">· Hub ID {approval.targetPortal.hubId}</span>
                  {approval.targetPortal.multiplePortals && (
                    <span className="text-text-muted">· confirme que este é o ambiente correto</span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  onClick={approval.onApprove}
                  disabled={approval.busy}
                >
                  {approval.busy
                    ? "Executando…"
                    : approval.targetPortal?.multiplePortals
                      ? `${copy.approveLabel} em ${approval.targetPortal.typeLabel}`
                      : copy.approveLabel}
                </Button>
                <Button type="button" onClick={approval.onReject} disabled={approval.busy}>
                  Rejeitar
                </Button>
                <span className="text-xs text-text-muted">
                  Expira em {formatExpiresIn(approval.expiresAt)}
                </span>
              </div>
            </div>
          )}
          {state === "expired" && (
            <p className="border-t border-border pt-3 text-[13px] text-text-muted">
              Esta prévia passou da janela de 10 minutos. Peça ao Claude para refazer e gerar
              uma nova proposta.
            </p>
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
    <div className="flex flex-wrap gap-1.5">
      <Badge>Tipo: {policy.labels.action}</Badge>
      <Badge>Alvo: {policy.labels.target}</Badge>
      <Badge tone={riskTone(policy.riskLevel)}>Risco: {policy.labels.risk}</Badge>
      <Badge>Aprovação: {policy.labels.approval}</Badge>
      {policy.isBulk && <Badge tone="warning">Em massa</Badge>}
      {policy.isDestructive && <Badge tone="danger">Destrutiva</Badge>}
    </div>
  );
}

function riskTone(risk: ToolPolicy["riskLevel"]): BadgeTone {
  switch (risk) {
    case "high":
      return "danger";
    case "medium":
      return "warning";
    case "low":
      return "success";
  }
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-[13px] font-semibold uppercase tracking-wider text-text-muted">{label}</div>
      {children}
    </div>
  );
}

function humanizeToolName(name: string): string {
  const words = name.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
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
