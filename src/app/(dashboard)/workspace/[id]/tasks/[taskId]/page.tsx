import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ChatClient } from "./chat-client";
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

  const { data: messagesData } = await supabase
    .from("messages")
    .select("id, role, content, synthetic, created_at")
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });

  const messages: MessageRow[] = (messagesData ?? []).map((m) => ({
    id: m.id,
    role: m.role as MessageRow["role"],
    content: m.content,
    synthetic: m.synthetic,
    created_at: m.created_at,
  }));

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

      <ChatClient taskId={task.id} messages={messages} />
    </div>
  );
}
