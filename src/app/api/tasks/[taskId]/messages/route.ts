import type { NextRequest } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { requireTaskMember } from "@/lib/auth/require-task-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadWorkspaceBundle } from "@/lib/workspace/load-workspace-bundle";
import { runChatLoop, resolveModel, type ChatEvent } from "@/lib/claude/chat";
import { sanitizeAnthropicHistory } from "@/lib/claude/sanitize-history";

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
// Auth: requireTaskMember(taskId) gates the request and yields the Task row
// in one call. loadWorkspaceBundle is then called for the Client + HubSpot +
// Context Files projection — its internal requireWorkspaceMember succeeds
// trivially because Task membership implies Workspace membership.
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

  // Initiative fetch (for Model Preference resolution) parallelizes with the
  // Workspace Bundle load — both are independent reads gated by the same
  // membership we just verified.
  const [initiativeResp, bundleResult] = await Promise.all([
    supabase
      .from("initiatives")
      .select("preferred_provider, default_model")
      .eq("id", task.initiative_id)
      .maybeSingle(),
    loadWorkspaceBundle({ workspaceId: task.workspace_id }),
  ]);
  if (!initiativeResp.data) {
    return new Response("Initiative não encontrada.", { status: 500 });
  }
  if (!bundleResult.ok) {
    if (bundleResult.reason === "not_signed_in") {
      return new Response("Não autenticado.", { status: 401 });
    }
    return new Response("Acesso negado.", {
      status: bundleResult.reason === "forbidden" ? 403 : 404,
    });
  }
  const { user, bundle } = bundleResult;
  const { provider, model } = resolveModel({
    initiative: initiativeResp.data,
    task: { preferred_model: task.preferred_model },
  });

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

  // History sanitisation lives in `src/lib/claude/sanitize-history.ts` —
  // the two repair passes (orphan tool_uses + consecutive user collapse) are
  // a load-bearing invariant before every Anthropic call. Persisted rows
  // stay intact; the repair is request-shape only.
  const historyParams: Anthropic.Messages.MessageParam[] = (existingMessages ?? []).map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content as unknown as Anthropic.Messages.ContentBlockParam[],
  }));
  const initialMessages = sanitizeAnthropicHistory([
    ...historyParams,
    { role: "user", content: userBlocks },
  ]);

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
          workspaceId: bundle.workspace.id,
          userId: user.id,
          taskId: task.id,
          provider,
          model,
          systemPromptInput: {
            workspace: {
              id: bundle.workspace.id,
              clientName: bundle.client?.name ?? bundle.workspace.name,
              hubDomain: bundle.hubspot?.hub_domain ?? null,
              hubId: bundle.hubspot?.hub_id ?? null,
              context: bundle.workspace.context ?? "",
              contextUpdatedAt: bundle.workspace.context_updated_at,
            },
            task: {
              id: task.id,
              title: task.title,
              status: task.status,
              description: task.description,
              createdAt: task.created_at,
            },
            files: bundle.files.map((f) => ({
              id: f.id,
              name: f.name,
              mimeType: f.mime_type,
              sizeBytes: f.size_bytes,
              category: f.category,
              initiative: f.initiative
                ? { name: f.initiative.name, status: f.initiative.status }
                : null,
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

