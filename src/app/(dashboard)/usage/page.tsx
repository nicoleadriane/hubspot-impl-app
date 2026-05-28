import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { formatCost } from "@/lib/format/cost";
import { requireUser } from "@/lib/auth/require-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// =============================================================================
// /usage — cross-Workspace cost & token panel for every Task the caller can
// see. Auth is just requireUser — the underlying tables (v_task_costs is
// security_invoker, audit_log + messages have RLS via is_workspace_member)
// gate each row to Workspaces the user is a member of. So this single global
// page acts per-Workspace at the data layer without any explicit filtering
// here.
//
// Sort: total cost desc (most expensive first). Ties broken by last_used_at
// desc. All-time window — date filtering is deferred until we have weeks of
// data and a real "which month?" question.
//
// Tools column comes from a separate audit_log → messages.task_id join.
// Top 4 tools per task by call count; overflow shown as "+N".
// =============================================================================

const TOOLS_VISIBLE_LIMIT = 4;

export default async function UsagePage() {
  const auth = await requireUser();
  if (!auth.ok) {
    return (
      <Panel title="Uso">
        <p className="text-text-disabled text-[12px]">Sessão expirada. Faça login.</p>
      </Panel>
    );
  }

  const supabase = await createSupabaseServerClient();

  // RLS does the heavy lifting on each of these queries — the caller only
  // sees tasks/audit rows in Workspaces they are a member of. No explicit
  // workspace filter here.
  const [{ data: costs }, { data: auditRows }] = await Promise.all([
    supabase
      .from("v_task_costs")
      .select(
        "task_id, workspace_id, calls, total_cost_micro_usd, total_input_tokens, total_output_tokens, total_cache_creation_tokens, total_cache_read_tokens, last_used_at",
      )
      .order("total_cost_micro_usd", { ascending: false, nullsFirst: false })
      .order("last_used_at", { ascending: false, nullsFirst: false }),
    supabase
      .from("audit_log")
      .select("tool_name, claude_message_id")
      .not("claude_message_id", "is", null),
  ]);

  const taskIds = (costs ?? [])
    .map((c) => c.task_id)
    .filter((id): id is string => typeof id === "string");

  // Tasks + Initiative + Workspace + Client lookups. PostgREST embeds via FK
  // (initiatives → workspaces → clients) so one round-trip suffices.
  const { data: tasks } =
    taskIds.length === 0
      ? { data: [] as TaskJoinRow[] }
      : await supabase
          .from("tasks")
          .select(
            "id, title, initiatives!inner(id, name, workspaces!inner(id, name, clients(name)))",
          )
          .in("id", taskIds);

  // Messages → task_id mapping, used to attribute each audit_log row to a
  // task. claude_message_id is nullable (ON DELETE SET NULL) — rows where it
  // was nulled out can't be attributed, so they drop out.
  const messageIds = (auditRows ?? [])
    .map((r) => r.claude_message_id)
    .filter((id): id is string => typeof id === "string");
  const { data: messageRows } =
    messageIds.length === 0
      ? { data: [] as { id: string; task_id: string }[] }
      : await supabase.from("messages").select("id, task_id").in("id", messageIds);

  const taskById = new Map<string, TaskJoinRow>();
  for (const t of (tasks ?? []) as TaskJoinRow[]) taskById.set(t.id, t);

  const taskByMessageId = new Map<string, string>();
  for (const m of messageRows ?? []) taskByMessageId.set(m.id, m.task_id);

  // Aggregate tool_name counts per task.
  const toolsByTask = new Map<string, Map<string, number>>();
  for (const row of auditRows ?? []) {
    if (!row.claude_message_id) continue;
    const taskId = taskByMessageId.get(row.claude_message_id);
    if (!taskId) continue;
    let bucket = toolsByTask.get(taskId);
    if (!bucket) {
      bucket = new Map<string, number>();
      toolsByTask.set(taskId, bucket);
    }
    bucket.set(row.tool_name, (bucket.get(row.tool_name) ?? 0) + 1);
  }

  const rows: UsageRow[] = [];
  for (const c of costs ?? []) {
    if (!c.task_id || !c.workspace_id) continue;
    const task = taskById.get(c.task_id);
    if (!task) continue;
    const workspace = task.initiatives.workspaces;
    const clientName = workspace.clients?.name ?? workspace.name;

    const input = Number(c.total_input_tokens ?? 0);
    const output = Number(c.total_output_tokens ?? 0);
    const cacheRead = Number(c.total_cache_read_tokens ?? 0);
    const cacheCreation = Number(c.total_cache_creation_tokens ?? 0);
    const totalInputAcrossModes = input + cacheRead + cacheCreation;
    const cacheHitPct =
      totalInputAcrossModes > 0 ? (cacheRead / totalInputAcrossModes) * 100 : null;

    rows.push({
      taskId: c.task_id,
      taskTitle: task.title,
      workspaceId: workspace.id,
      initiativeId: task.initiatives.id,
      clientName,
      initiativeName: task.initiatives.name,
      inputTokens: input + cacheRead + cacheCreation,
      outputTokens: output,
      cacheHitPct,
      costMicroUsd: Number(c.total_cost_micro_usd ?? 0),
      tools: Array.from(toolsByTask.get(c.task_id)?.entries() ?? [])
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
    });
  }

  return (
    <Panel title="Uso" className="w-full">
      <p className="text-text-disabled text-[11px] mb-3">
        Tokens e custo por task em todos os workspaces. Ordenado pela task
        mais cara primeiro. Custo em USD; tokens incluem input + leituras +
        criações de cache.
      </p>
      {rows.length === 0 ? (
        <div className="text-[12px] text-text-disabled border border-border-dark bg-surface-raised p-3">
          Nenhuma task com uso registrado ainda. Inicie uma conversa com o
          Claude pra ver dados aqui.
        </div>
      ) : (
        <table className="w-full border border-border-darker">
          <thead className="bg-surface">
            <tr>
              <Th>Cliente</Th>
              <Th>Iniciativa</Th>
              <Th>Task</Th>
              <Th className="w-20 text-right">Input</Th>
              <Th className="w-20 text-right">Output</Th>
              <Th className="w-20 text-right">Cache</Th>
              <Th className="w-24 text-right">Custo</Th>
              <Th>Tools</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.taskId} className="border-t border-border-dark align-top">
                <Td>{r.clientName}</Td>
                <Td className="text-text-disabled">{r.initiativeName}</Td>
                <Td>
                  <Link
                    href={`/workspace/${r.workspaceId}/initiatives/${r.initiativeId}?chat=${r.taskId}`}
                    className="text-accent underline"
                  >
                    {r.taskTitle}
                  </Link>
                </Td>
                <Td className="text-right tabular-nums text-[13px] font-bold">
                  {formatTokenCount(r.inputTokens)}
                </Td>
                <Td className="text-right tabular-nums text-[13px] font-bold">
                  {formatTokenCount(r.outputTokens)}
                </Td>
                <Td className="text-right tabular-nums text-[13px] font-bold">
                  {r.cacheHitPct === null ? "—" : `${Math.round(r.cacheHitPct)}%`}
                </Td>
                <Td className="text-right tabular-nums text-[13px] font-bold">
                  {formatCost(r.costMicroUsd)}
                </Td>
                <Td className="text-[12px] text-text-disabled">
                  {formatTools(r.tools)}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

// -----------------------------------------------------------------------------
// Local types — shape of the embedded select returned by PostgREST.
// -----------------------------------------------------------------------------

type TaskJoinRow = {
  id: string;
  title: string;
  initiatives: {
    id: string;
    name: string;
    workspaces: {
      id: string;
      name: string;
      clients: { name: string } | null;
    };
  };
};

type UsageRow = {
  taskId: string;
  taskTitle: string;
  workspaceId: string;
  initiativeId: string;
  clientName: string;
  initiativeName: string;
  inputTokens: number;
  outputTokens: number;
  cacheHitPct: number | null;
  costMicroUsd: number;
  tools: Array<{ name: string; count: number }>;
};

// -----------------------------------------------------------------------------
// Formatting helpers
// -----------------------------------------------------------------------------

function formatTokenCount(n: number): string {
  if (n === 0) return "—";
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`;
  return `${(n / 1_000_000).toFixed(2)}M`;
}

function formatTools(tools: Array<{ name: string; count: number }>): string {
  if (tools.length === 0) return "—";
  const visible = tools.slice(0, TOOLS_VISIBLE_LIMIT);
  const overflow = tools.length - visible.length;
  const text = visible.map((t) => `${shortenTool(t.name)}×${t.count}`).join(", ");
  return overflow > 0 ? `${text} (+${overflow})` : text;
}

// Tool names are long (e.g., bulk_create_hubspot_properties) — shorten to
// something readable inside a narrow cell. Strip the hubspot prefix/suffix
// noise and collapse to the verb+object portion.
function shortenTool(name: string): string {
  return name.replace(/_hubspot_/g, "_").replace(/^read_/, "");
}

function Th({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      className={`text-left px-2 py-1 border-b border-border-darker font-bold ${className}`.trim()}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <td className={`px-2 py-1 ${className}`.trim()}>{children}</td>;
}
