import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadWorkspaceBundle } from "@/lib/workspace/load-workspace-bundle";
import { getToolUses } from "@/lib/claude/message-blocks";
import { pairApprovalsWithMessages } from "@/lib/claude/write-approval-gate";
import { FILE_CATEGORIES } from "@/lib/workspace-files/types";
import { InitiativeSidebar } from "../../initiatives/[initiativeId]/_components/initiative-sidebar";
import { ChatClient } from "./chat-client";
import { IncompleteTurnBanner } from "./incomplete-turn-banner";
import { TaskModelSelector } from "./_components/task-model-selector";
import { TaskStatusSelector } from "./_components/task-status-selector";
import type { MessageRow } from "./message-bubble";

type Params = { id: string; taskId: string };

export default async function TaskPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id, taskId } = await params;

  const supabase = await createSupabaseServerClient();
  const { data: task } = await supabase
    .from("tasks")
    .select(
      "id, workspace_id, initiative_id, title, status, description, created_at, preferred_model",
    )
    .eq("id", taskId)
    .maybeSingle();

  if (!task || task.workspace_id !== id) {
    notFound();
  }

  const bundleResult = await loadWorkspaceBundle({ workspaceId: task.workspace_id });
  if (!bundleResult.ok) notFound();
  const { bundle } = bundleResult;

  // Sidebar feed: the parent Initiative + per-section counts. Three reads in
  // parallel so the chat page renders as fast as the Initiative pages.
  const [initiativeResult, tasksResult, filesResult, messagesResult] = await Promise.all([
    supabase
      .from("initiatives")
      .select("id, name, status, preferred_provider, default_model")
      .eq("id", task.initiative_id)
      .maybeSingle(),
    supabase
      .from("tasks")
      .select("id, title, status, created_at")
      .eq("initiative_id", task.initiative_id)
      .order("created_at", { ascending: false }),
    supabase
      .from("workspace_files")
      .select("id, name, category, mime_type, size_bytes, uploaded_at")
      .eq("initiative_id", task.initiative_id),
    supabase
      .from("messages")
      .select("id, role, content, synthetic, created_at")
      .eq("task_id", taskId)
      .order("created_at", { ascending: true }),
  ]);

  if (!initiativeResult.data) notFound();
  const initiative = initiativeResult.data;
  const byCategory: Record<string, number> = Object.fromEntries(
    FILE_CATEGORIES.map((c) => [c, 0]),
  );
  for (const row of filesResult.data ?? []) {
    byCategory[row.category] = (byCategory[row.category] ?? 0) + 1;
  }
  const messagesData = messagesResult.data ?? [];
  const assistantMessageIds = messagesData
    .filter((m) => m.role === "assistant")
    .map((m) => m.id);
  const usageResult =
    assistantMessageIds.length > 0
      ? await supabase
          .from("claude_usage_metrics")
          .select("message_id, cost_micro_usd")
          .in("message_id", assistantMessageIds)
      : { data: [] };

  const costByMessageId = new Map<string, number>();
  for (const row of usageResult.data ?? []) {
    if (!row.message_id) continue;
    const previous = costByMessageId.get(row.message_id) ?? 0;
    costByMessageId.set(row.message_id, previous + Number(row.cost_micro_usd ?? 0));
  }

  const messages: MessageRow[] = messagesData.map((m) => ({
    id: m.id,
    role: m.role as MessageRow["role"],
    content: m.content,
    synthetic: m.synthetic,
    created_at: m.created_at,
    costMicroUsd: costByMessageId.get(m.id),
  }));

  const approvalsByToolUseId = await pairApprovalsWithMessages({
    workspaceId: task.workspace_id,
    messages,
  });

  const incompleteTurn = isLastTurnIncomplete(messages);

  return (
    <div className="grid grid-cols-[260px_1fr] gap-4 w-full">
      <InitiativeSidebar
        workspaceId={task.workspace_id}
        initiativeId={initiative.id}
        initiativeName={initiative.name}
        status={initiative.status}
        counts={{ tasks: tasksResult.data?.length ?? 0, byCategory }}
        tasks={tasksResult.data ?? []}
        files={filesResult.data ?? []}
      />

      <div className="space-y-3 min-w-0 max-w-4xl">
        <Panel title={task.title}>
          <div className="flex items-center justify-between gap-3 text-[11px]">
            <div>
              <Link
                href={`/workspace/${id}/initiatives/${initiative.id}/tasks`}
                className="text-accent underline"
              >
                ← {initiative.name}
              </Link>
              <span className="text-text-disabled mx-2">·</span>
              <TaskStatusSelector
                workspaceId={task.workspace_id}
                taskId={task.id}
                currentStatus={task.status}
              />
            </div>
            <div className="flex items-center gap-3 text-text-disabled">
              <TaskModelSelector
                workspaceId={task.workspace_id}
                taskId={task.id}
                initiativeProvider={initiative.preferred_provider}
                currentModel={task.preferred_model}
                initiativeDefaultModel={initiative.default_model}
              />
              <span>
                criada em{" "}
                {new Date(task.created_at).toLocaleDateString("pt-BR")}
              </span>
            </div>
          </div>
          {task.description && (
            <div className="mt-2 pt-2 border-t border-t-border-dark text-[12px] whitespace-pre-wrap">
              {task.description}
            </div>
          )}
        </Panel>

        {incompleteTurn && <IncompleteTurnBanner />}

        <ChatClient
          workspaceId={task.workspace_id}
          taskId={task.id}
          messages={messages}
          approvalsByToolUseId={approvalsByToolUseId}
          contextFiles={bundle.files.filter((f) => f.initiative === null)}
        />
      </div>
    </div>
  );
}


// True when the last persisted message is an assistant turn with a local
// `tool_use` block — the chat loop persists tool_results as synthetic user
// messages that follow, so a trailing tool_use means either the loop is
// still mid-execution server-side or it crashed and the user should refresh.
// Hosted `server_tool_use` blocks (web_search) bundle their result in the
// same assistant message and are NOT a signal of incompleteness.
function isLastTurnIncomplete(messages: MessageRow[]): boolean {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant") return false;
  return getToolUses(last.content).length > 0;
}
