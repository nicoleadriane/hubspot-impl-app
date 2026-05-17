import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// =============================================================================
// GET /api/tasks/[taskId]/state
//
// Re-hydration endpoint for the chat client. Returns the full task + workspace
// snapshot the UI needs to render after a hard reload or a stream disconnect:
//   - task: id, title, status, description, created_at
//   - workspace: id, name, context.md content + timestamp
//   - messages: ordered history (id, role, content, synthetic, metadata, created_at)
//   - pendingApprovals: non-expired dry-run handshakes (for cards still
//     showing the [Aprovar] / [Rejeitar] buttons)
//
// Server Components on the Task page can read directly from DB; this endpoint
// exists for the client side to refetch after disconnects without a full
// page reload.
// =============================================================================

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ taskId: string }> };

export async function GET(_req: NextRequest, { params }: RouteContext): Promise<Response> {
  const { taskId } = await params;

  const userResult = await requireUser();
  if (!userResult.ok) {
    return new Response("Não autenticado.", { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: task } = await supabase
    .from("tasks")
    .select("id, workspace_id, title, status, description, created_at")
    .eq("id", taskId)
    .maybeSingle();
  if (!task) {
    return new Response("Task não encontrada.", { status: 404 });
  }

  const wsResult = await requireWorkspaceMember(task.workspace_id);
  if (!wsResult.ok) {
    return new Response("Acesso negado.", { status: 403 });
  }

  const [messagesResp, approvalsResp] = await Promise.all([
    supabase
      .from("messages")
      .select("id, role, content, synthetic, metadata, created_at")
      .eq("task_id", taskId)
      .order("created_at", { ascending: true }),
    supabase
      .from("pending_write_approvals")
      .select("id, tool_name, input_hash, claude_message_id, created_at, expires_at")
      .eq("workspace_id", task.workspace_id)
      .gt("expires_at", new Date().toISOString()),
  ]);

  return Response.json({
    task: {
      id: task.id,
      title: task.title,
      status: task.status,
      description: task.description,
      created_at: task.created_at,
    },
    workspace: {
      id: wsResult.workspace.id,
      name: wsResult.workspace.name,
      context: wsResult.workspace.context,
      context_updated_at: wsResult.workspace.context_updated_at,
    },
    messages: messagesResp.data ?? [],
    pendingApprovals: approvalsResp.data ?? [],
  });
}
