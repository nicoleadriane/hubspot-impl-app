import type { NextRequest } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { requireTaskMember } from "@/lib/auth/require-task-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadWorkspaceBundle } from "@/lib/workspace/load-workspace-bundle";
import { runChatLoop, resolveModel, type ChatEvent } from "@/lib/claude/chat";
import { getToolUses, getToolResultMap } from "@/lib/claude/message-blocks";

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

  // Workspace-wide Initiative Files (ADR 0002). One join lets us tag each
  // entry with its Initiative's name + status so the model can weight
  // active vs archived in the Context Catalog.
  const { data: initiativeFileRows } = await supabase
    .from("initiative_files")
    .select("id, name, mime_type, size_bytes, category, initiatives(name, status)")
    .eq("workspace_id", task.workspace_id);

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

  // Sanitize history before handing it to Anthropic. Two repair passes:
  //   1. repairOrphanToolUses — every `tool_use` must be followed by a
  //      matching `tool_result`. Mid-flight failures (stop=max_tokens,
  //      network drop, crash) can leave orphans. We splice synthetic
  //      `tool_result` blocks of `is_error: true` in-memory.
  //   2. collapseConsecutiveUserMessages — Anthropic requires alternation
  //      between user and assistant. If the user sent multiple messages
  //      while the chat was stuck (or while server-side state was being
  //      repaired across turns), consecutive user rows pile up. We
  //      concatenate their blocks into a single user turn before sending.
  //
  // Both repairs are in-memory only — original DB rows stay intact so the
  // UI keeps the full history visible.
  const historyParams: Anthropic.Messages.MessageParam[] = (existingMessages ?? []).map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content as unknown as Anthropic.Messages.ContentBlockParam[],
  }));
  const initialMessages: Anthropic.Messages.MessageParam[] = collapseConsecutiveUserMessages([
    ...repairOrphanToolUses(historyParams),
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
            contextFiles: bundle.contextFiles.map((f) => ({
              id: f.id,
              name: f.name,
              mimeType: f.mime_type,
              sizeBytes: f.size_bytes,
            })),
            initiativeFiles: (initiativeFileRows ?? []).map((f) => ({
              id: f.id,
              name: f.name,
              mimeType: f.mime_type,
              sizeBytes: f.size_bytes,
              category: f.category,
              initiativeName: f.initiatives?.name ?? "?",
              initiativeStatus: f.initiatives?.status ?? "?",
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

// Pre-flight repair of message history. For every assistant turn that
// contains `tool_use` blocks, the API expects the NEXT message (or the next
// user-role message) to carry `tool_result` blocks with matching ids. If
// any id is missing, we splice a synthetic `tool_result` of `is_error: true`
// in-place so the request goes through. We do not mutate the persisted DB
// rows — the repair lives only in the request we forward to Anthropic.
function repairOrphanToolUses(
  history: Anthropic.Messages.MessageParam[],
): Anthropic.Messages.MessageParam[] {
  const out: Anthropic.Messages.MessageParam[] = [];
  for (let i = 0; i < history.length; i++) {
    const msg = history[i];
    out.push(msg);

    if (msg.role !== "assistant") continue;
    const toolUses = getToolUses(msg.content);
    if (toolUses.length === 0) continue;

    const next = history[i + 1];
    const existingResults =
      next && next.role === "user" ? getToolResultMap(next.content) : new Map();
    const missing = toolUses.filter((tu) => !existingResults.has(tu.id));
    if (missing.length === 0) continue;

    const recoveryBlocks: Anthropic.Messages.ContentBlockParam[] = missing.map((tu) => ({
      type: "tool_result",
      tool_use_id: tu.id,
      content:
        "Execução do tool foi interrompida antes de completar (provavelmente o turno anterior bateu no limite de tokens). Pode reemitir a chamada — desta vez deve completar.",
      is_error: true,
    }));

    if (next && next.role === "user") {
      // Prepend missing tool_results to the existing next-user message so
      // both pair with the assistant's tool_use AND keep the user's text.
      const existingBlocks = Array.isArray(next.content)
        ? (next.content as Anthropic.Messages.ContentBlockParam[])
        : [{ type: "text" as const, text: String(next.content) }];
      // Replace the entry we'll push on the next iteration.
      history[i + 1] = { role: "user", content: [...recoveryBlocks, ...existingBlocks] };
    } else {
      // No following message at all — append a fresh synthetic user message.
      out.push({ role: "user", content: recoveryBlocks });
    }
  }
  return out;
}

// Anthropic requires alternation between user and assistant messages. If
// the persisted history has consecutive user turns (e.g. the user retried
// while the chat was stuck), concatenate their blocks into a single user
// turn so the API accepts the request.
function collapseConsecutiveUserMessages(
  messages: Anthropic.Messages.MessageParam[],
): Anthropic.Messages.MessageParam[] {
  const out: Anthropic.Messages.MessageParam[] = [];
  for (const msg of messages) {
    const last = out[out.length - 1];
    if (last && last.role === "user" && msg.role === "user") {
      const lastBlocks = blocksOf(last.content);
      const newBlocks = blocksOf(msg.content);
      out[out.length - 1] = { role: "user", content: [...lastBlocks, ...newBlocks] };
    } else {
      out.push(msg);
    }
  }
  return out;
}

function blocksOf(
  content: Anthropic.Messages.MessageParam["content"],
): Anthropic.Messages.ContentBlockParam[] {
  if (typeof content === "string") return [{ type: "text", text: content }];
  return content as Anthropic.Messages.ContentBlockParam[];
}
