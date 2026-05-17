import type { NextRequest } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { requireUser } from "@/lib/auth/require-user";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runChatLoop, type ChatEvent } from "@/lib/claude/chat";

// =============================================================================
// POST /api/tasks/[taskId]/messages
//
// Single endpoint per the plan (D3). One request opens an SSE stream covering
// the entire multi-turn loop (Claude → tools → Claude → … → end_turn). The
// server persists each turn before returning, so client disconnects do not
// lose work.
//
// Body: { content: string } — plain user text. Approval/reject buttons in
// the UI send canned strings ("Aprovado, prossiga." / "Cancelar.") via this
// same endpoint; the server makes no distinction. Future: accept content
// block arrays if user can attach inline files (deferred).
//
// Auth: requireWorkspaceMember(task.workspace_id). RLS on the messages table
// also enforces membership, but the explicit gate gives us clearer 4xx
// responses before opening the stream.
// =============================================================================

export const dynamic = "force-dynamic";
// Node runtime: Anthropic SDK and Supabase admin client both rely on Node
// APIs. Railway is Node end-to-end anyway, so no edge tradeoff.
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ taskId: string }> };

export async function POST(req: NextRequest, { params }: RouteContext): Promise<Response> {
  const { taskId } = await params;

  // Parse body once. If invalid, fail fast before any auth roundtrips.
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("Body deve ser JSON com { content: string }.", { status: 400 });
  }
  const userContent = extractContent(body);
  if (userContent === null) {
    return new Response("Body deve ser { content: string } não-vazio.", { status: 400 });
  }
  const userMetadata = extractMetadata(body);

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
    return new Response("Acesso negado.", {
      status: wsResult.reason === "forbidden" ? 403 : 404,
    });
  }

  // hubspot_connections is service-role only (see CONTEXT.md invariants).
  const admin = createSupabaseAdminClient();
  const { data: hsConn } = await admin
    .from("hubspot_connections")
    .select("hub_id, hub_domain, revoked_at")
    .eq("workspace_id", task.workspace_id)
    .maybeSingle();
  const portalActive = hsConn && !hsConn.revoked_at;

  // Fresh client name (workspaces.name is snapshotted at creation by the
  // trigger and can drift if the client was renamed afterwards).
  const { data: client } = await supabase
    .from("clients")
    .select("name")
    .eq("id", wsResult.workspace.client_id)
    .maybeSingle();

  const { data: contextFiles } = await supabase
    .from("workspace_context_files")
    .select("id, name, mime_type, size_bytes")
    .eq("workspace_id", task.workspace_id)
    .order("uploaded_at", { ascending: false });

  const { data: existingMessages } = await supabase
    .from("messages")
    .select("role, content")
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });

  // Persist user message BEFORE opening the stream — guarantees the user's
  // input is durable even if the stream errors immediately.
  const userBlocks: Anthropic.Messages.ContentBlockParam[] = [
    { type: "text", text: userContent },
  ];
  const { data: userMsgRow, error: userMsgErr } = await supabase
    .from("messages")
    .insert({
      task_id: taskId,
      role: "user",
      content: userBlocks as never,
      synthetic: false,
      metadata: userMetadata as never,
    })
    .select("id")
    .single();
  if (userMsgErr || !userMsgRow) {
    return new Response(`Falha ao persistir mensagem do usuário: ${userMsgErr?.message ?? "?"}`, {
      status: 500,
    });
  }

  const initialMessages: Anthropic.Messages.MessageParam[] = [
    ...(existingMessages ?? []).map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content as unknown as Anthropic.Messages.ContentBlockParam[],
    })),
    { role: "user", content: userBlocks },
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // Client gone. Continue work; subsequent enqueues will keep
          // failing silently. The loop completes server-side either way.
        }
      };

      // Notify the client that the user message landed before the model
      // call starts. Useful for the UI to flip from "sending" to "thinking".
      emit({
        type: "turn_persisted",
        messageId: userMsgRow.id,
        role: "user",
        synthetic: false,
      });

      try {
        await runChatLoop({
          workspaceId: task.workspace_id,
          userId: userResult.user.id,
          taskId: task.id,
          systemPromptInput: {
            workspace: {
              id: wsResult.workspace.id,
              clientName: client?.name ?? wsResult.workspace.name,
              hubDomain: portalActive ? hsConn!.hub_domain : null,
              hubId: portalActive ? hsConn!.hub_id : null,
              context: wsResult.workspace.context ?? "",
              contextUpdatedAt: wsResult.workspace.context_updated_at,
            },
            task: {
              id: task.id,
              title: task.title,
              status: task.status,
              description: task.description,
              createdAt: task.created_at,
            },
            contextFiles: (contextFiles ?? []).map((f) => ({
              id: f.id,
              name: f.name,
              mimeType: f.mime_type,
              sizeBytes: f.size_bytes,
            })),
          },
          initialMessages,
          emit,
        });
      } catch (err) {
        emit({
          type: "error",
          code: "loop_exception",
          message: err instanceof Error ? err.message : String(err),
        });
      } finally {
        try {
          controller.close();
        } catch {
          // ignore — controller may already be closed (client disconnect).
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

function extractContent(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const content = (body as { content?: unknown }).content;
  if (typeof content !== "string") return null;
  const trimmed = content.trim();
  return trimmed.length === 0 ? null : trimmed;
}

// Optional metadata sidecar persisted on the user message row. Today only
// prompt-template provenance flows through here. Returns null when absent so
// the insert keeps `metadata` as SQL NULL instead of an empty object.
function extractMetadata(body: unknown): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null) return null;
  const meta = (body as { metadata?: unknown }).metadata;
  if (typeof meta !== "object" || meta === null || Array.isArray(meta)) return null;
  return meta as Record<string, unknown>;
}
