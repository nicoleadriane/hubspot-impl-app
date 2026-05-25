import type { NextRequest } from "next/server";
import { requireTaskMember } from "@/lib/auth/require-task-member";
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

  const access = await requireTaskMember(taskId);
  if (!access.ok) {
    if (access.reason === "not_signed_in") {
      return new Response("Não autenticado.", { status: 401 });
    }
    if (access.reason === "user_sync_failed") {
      return new Response(`Falha ao sincronizar usuário: ${access.message}`, { status: 500 });
    }
    return new Response("Acesso negado.", { status: 403 });
  }
  const { task } = access;

  const supabase = await createSupabaseServerClient();
  const [workspaceResp, messagesResp, approvalsResp] = await Promise.all([
    supabase
      .from("workspaces")
      .select("id, name, context, context_updated_at")
      .eq("id", task.workspace_id)
      .maybeSingle(),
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
  if (!workspaceResp.data) {
    return new Response("Workspace não encontrado.", { status: 404 });
  }

  return Response.json({
    task: {
      id: task.id,
      title: task.title,
      status: task.status,
      description: task.description,
      created_at: task.created_at,
    },
    workspace: {
      id: workspaceResp.data.id,
      name: workspaceResp.data.name,
      context: workspaceResp.data.context,
      context_updated_at: workspaceResp.data.context_updated_at,
    },
    messages: messagesResp.data ?? [],
    pendingApprovals: approvalsResp.data ?? [],
  });
}
