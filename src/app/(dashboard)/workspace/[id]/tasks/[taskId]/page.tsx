import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashToolInput } from "@/lib/claude/tools/hash";
import { ChatClient } from "./chat-client";
import { IncompleteTurnBanner } from "./incomplete-turn-banner";
import type { MessageRow } from "./message-bubble";

type Params = { id: string; taskId: string };

const STATUS_LABEL: Record<string, string> = {
  open: "Aberta",
  in_progress: "Em andamento",
  done: "Concluída",
  archived: "Arquivada",
};

export default async function TaskPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id, taskId } = await params;

  const supabase = await createSupabaseServerClient();
  const { data: task } = await supabase
    .from("tasks")
    .select("id, workspace_id, title, status, description, created_at")
    .eq("id", taskId)
    .maybeSingle();

  if (!task || task.workspace_id !== id) {
    notFound();
  }

  const access = await requireWorkspaceMember(task.workspace_id);
  if (!access.ok) notFound();

  const [{ data: messagesData }, { data: pendingData }, { data: contextFilesData }] =
    await Promise.all([
      supabase
        .from("messages")
        .select("id, role, content, synthetic, created_at")
        .eq("task_id", taskId)
        .order("created_at", { ascending: true }),
      supabase
        .from("pending_write_approvals")
        .select("claude_message_id, tool_name, input_hash, expires_at")
        .eq("workspace_id", task.workspace_id),
      supabase
        .from("workspace_context_files")
        .select("id, name, mime_type")
        .eq("workspace_id", task.workspace_id)
        .order("uploaded_at", { ascending: false }),
    ]);

  const messages: MessageRow[] = (messagesData ?? []).map((m) => ({
    id: m.id,
    role: m.role as MessageRow["role"],
    content: m.content,
    synthetic: m.synthetic,
    created_at: m.created_at,
  }));

  // Pair every persisted tool_use block with a pending approval row (if any
  // matches by claude_message_id + tool_name + canonical input hash). The
  // hash is computed server-side so the client never needs canonicalization
  // or crypto primitives — it just looks up by tool_use_id.
  const approvalsByToolUseId: Record<string, { expiresAt: string }> = {};
  if (pendingData && pendingData.length > 0) {
    const approvalIndex = new Map<string, string>(); // key → expiresAt
    for (const a of pendingData) {
      approvalIndex.set(
        approvalKey(a.claude_message_id, a.tool_name, a.input_hash),
        a.expires_at,
      );
    }
    for (const m of messages) {
      if (m.role !== "assistant") continue;
      const blocks = Array.isArray(m.content) ? (m.content as unknown[]) : [];
      for (const raw of blocks) {
        if (typeof raw !== "object" || raw === null) continue;
        const b = raw as { type?: string; id?: unknown; name?: unknown; input?: unknown };
        if (b.type !== "tool_use" || typeof b.id !== "string" || typeof b.name !== "string") continue;
        const hash = hashToolInput(b.input);
        const expiresAt = approvalIndex.get(approvalKey(m.id, b.name, hash));
        if (expiresAt) {
          approvalsByToolUseId[b.id] = { expiresAt };
        }
      }
    }
  }

  const incompleteTurn = isLastTurnIncomplete(messages);

  return (
    <div className="space-y-3 w-full max-w-4xl">
      <Panel title={task.title}>
        <div className="flex items-center justify-between gap-3 text-[11px]">
          <div>
            <Link
              href={`/workspace/${id}`}
              className="text-accent underline"
            >
              ← {access.workspace.name}
            </Link>
            <span className="text-text-disabled ml-2">
              · {STATUS_LABEL[task.status] ?? task.status}
            </span>
          </div>
          <div className="text-text-disabled">
            criada em{" "}
            {new Date(task.created_at).toLocaleDateString("pt-BR")}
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
        contextFiles={contextFilesData ?? []}
      />
    </div>
  );
}

function approvalKey(messageId: string, toolName: string, hash: string): string {
  return `${messageId}${toolName}${hash}`;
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
  const blocks = Array.isArray(last.content) ? (last.content as unknown[]) : [];
  for (const raw of blocks) {
    if (typeof raw !== "object" || raw === null) continue;
    if ((raw as { type?: string }).type === "tool_use") return true;
  }
  return false;
}
