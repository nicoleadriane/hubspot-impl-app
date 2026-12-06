import type { NextRequest } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { requireTaskMember } from "@/lib/auth/require-task-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadWorkspaceBundle } from "@/lib/workspace/load-workspace-bundle";
import { runChatLoop, resolveModel, type ChatEvent } from "@/lib/claude/chat";
import {
  MAX_CHAT_IMAGES,
  MAX_CHAT_IMAGE_BYTES,
  isChatImageMediaType,
  type ChatImageAttachment,
  type ChatImageMediaType,
} from "@/lib/claude/image-attachments";
import { sanitizeAnthropicHistory } from "@/lib/claude/sanitize-history";
import { buildToolCatalog } from "@/lib/claude/tools";
import { executeToolUse } from "@/lib/claude/tools/executor";
import {
  HUBSPOT_PORTAL_TYPE_LABELS,
  getActiveHubspotPortal,
} from "@/lib/workspace/hubspot-portals";
import { isTaskKickoff } from "@/lib/claude/task-kickoff";

// =============================================================================
// POST /api/tasks/[taskId]/messages
//
// Single endpoint per the plan (D3). One request opens an SSE stream covering
// the entire multi-turn loop (Claude → tools → Claude → … → end_turn). The
// server persists each turn before returning, so client disconnects do not
// lose work.
//
// Body: { content: string, images?: ChatImageAttachment[] }. Tool approval
// buttons post metadata-only commands through the same endpoint; those execute
// the reviewed tool input without adding a visible chat message.
//
// Auth: requireTaskMember(taskId) gates the request and yields the Task row
// in one call. loadWorkspaceBundle is then called for the Client + HubSpot +
// Context Files projection — its internal requireWorkspaceMember succeeds
// trivially because Task membership implies Workspace membership.
// =============================================================================

export const dynamic = "force-dynamic";
// Node runtime: Anthropic SDK and Supabase admin client both rely on Node
// APIs. Runs as a Node serverless function on Vercel (ADR 0008).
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
  const userMetadata = extractMetadata(body);
  const approvedToolUse = extractApprovedToolUse(userMetadata);
  const parsedMessage = extractUserMessage(body, {
    allowEmpty: approvedToolUse !== null,
  });
  if (!parsedMessage.ok) {
    return new Response(parsedMessage.error, { status: 400 });
  }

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
      .select("id, name, preferred_provider, default_model")
      .eq("id", task.initiative_id)
      .maybeSingle(),
    loadWorkspaceBundle({ workspaceId: task.workspace_id }),
  ]);
  if (!initiativeResp.data) {
    return new Response("Initiative não encontrada.", { status: 500 });
  }
  const initiative = initiativeResp.data;
  if (!bundleResult.ok) {
    if (bundleResult.reason === "not_signed_in") {
      return new Response("Não autenticado.", { status: 401 });
    }
    return new Response("Acesso negado.", {
      status: bundleResult.reason === "forbidden" ? 403 : 404,
    });
  }
  const { user, bundle } = bundleResult;
  const activePortal = await getActiveHubspotPortal({
    workspaceId: task.workspace_id,
    hubspotConnectionId: task.hubspot_connection_id,
  });
  const { provider, model } = resolveModel({
    initiative: initiativeResp.data,
    task: { preferred_model: task.preferred_model },
  });

  const { data: existingMessages } = await supabase
    .from("messages")
    .select("role, content")
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });

  // Automatic scope kickoff only starts an EMPTY chat. Reopening the Task,
  // a second tab or a retry after the first message landed never re-sends it
  // (and never spends another model call).
  if (isTaskKickoff(userMetadata) && (existingMessages?.length ?? 0) > 0) {
    return new Response("Conversa já iniciada.", { status: 409 });
  }

  let userMsgRow: { id: string } | null = null;
  let userBlocks: Anthropic.Messages.ContentBlockParam[] = [];
  if (!approvedToolUse) {
    // Persist user message BEFORE opening the stream — guarantees the user's
    // input is durable even if the stream errors immediately.
    userBlocks = buildUserBlocks(parsedMessage.message);
    const userAttachments = parsedMessage.message.images.map((image) => ({
      type: "image",
      name: image.name,
      media_type: image.mediaType,
      size_bytes: image.sizeBytes,
    }));
    const { data, error } = await supabase
      .from("messages")
      .insert({
        task_id: taskId,
        role: "user",
        content: userBlocks as never,
        attachments: userAttachments as never,
        synthetic: false,
        metadata: userMetadata as never,
      })
      .select("id")
      .single();
    if (error || !data) {
      return new Response(`Falha ao persistir mensagem do usuário: ${error?.message ?? "?"}`, {
        status: 500,
      });
    }
    userMsgRow = data;
  }

  // History sanitisation lives in `src/lib/claude/sanitize-history.ts` —
  // the two repair passes (orphan tool_uses + consecutive user collapse) are
  // a load-bearing invariant before every Anthropic call. Persisted rows
  // stay intact; the repair is request-shape only.
  const historyParams: Anthropic.Messages.MessageParam[] = (existingMessages ?? []).map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content as unknown as Anthropic.Messages.ContentBlockParam[],
  }));
  const initialMessages = approvedToolUse
    ? []
    : sanitizeAnthropicHistory([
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
      // call starts. Tool approvals are metadata-only UI commands and do not
      // create a visible user turn.
      if (userMsgRow) {
        emit({
          type: "turn_persisted",
          messageId: userMsgRow.id,
          role: "user",
          synthetic: false,
        });
      }

      try {
        if (approvedToolUse) {
          await executeApprovedToolUse({
            approvedToolUse,
            workspaceId: bundle.workspace.id,
            hubspotConnectionId: activePortal?.id ?? null,
            userId: user.id,
            taskId: task.id,
            initiativeId: task.initiative_id,
            emit,
          });
          return;
        }

        await runChatLoop({
          workspaceId: bundle.workspace.id,
          hubspotConnectionId: activePortal?.id ?? null,
          userId: user.id,
          taskId: task.id,
          provider,
          model,
          systemPromptInput: {
            workspace: {
              id: bundle.workspace.id,
              clientName: bundle.client?.name ?? bundle.workspace.name,
              hubspotPortalLabel: activePortal
                ? (activePortal.displayName ??
                  activePortal.hubDomain ??
                  `Hub ID ${activePortal.hubId}`)
                : null,
              hubspotPortalTypeLabel: activePortal
                ? (HUBSPOT_PORTAL_TYPE_LABELS[activePortal.portalType] ??
                  activePortal.portalType)
                : null,
              hubDomain: activePortal?.hubDomain ?? null,
              hubId: activePortal?.hubId ?? null,
              context: bundle.workspace.context ?? "",
              contextUpdatedAt: bundle.workspace.context_updated_at,
            },
            task: {
              id: task.id,
              initiativeId: task.initiative_id,
              initiativeName: initiative.name,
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

type ParsedUserMessage =
  | { ok: true; message: { text: string; images: ChatImageAttachment[] } }
  | { ok: false; error: string };

function extractUserMessage(
  body: unknown,
  options: { allowEmpty?: boolean } = {},
): ParsedUserMessage {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Body deve ser JSON com { content: string }." };
  }
  const rawContent = (body as { content?: unknown }).content;
  if (rawContent !== undefined && typeof rawContent !== "string") {
    return { ok: false, error: "Body deve conter { content: string }." };
  }
  if (rawContent === undefined && !options.allowEmpty) {
    return { ok: false, error: "Body deve conter { content: string }." };
  }
  const content = rawContent ?? "";
  const trimmed = content.trim();
  const imagesResult = extractImages((body as { images?: unknown }).images);
  if (!imagesResult.ok) return imagesResult;

  if (!options.allowEmpty && trimmed.length === 0 && imagesResult.images.length === 0) {
    return { ok: false, error: "Envie uma mensagem ou anexe ao menos uma imagem." };
  }

  return {
    ok: true,
    message: {
      text: trimmed,
      images: imagesResult.images,
    },
  };
}

type ExtractImagesResult =
  | { ok: true; images: ChatImageAttachment[] }
  | { ok: false; error: string };

function extractImages(rawImages: unknown): ExtractImagesResult {
  if (rawImages === undefined) return { ok: true, images: [] };
  if (!Array.isArray(rawImages)) {
    return { ok: false, error: "images deve ser uma lista." };
  }
  if (rawImages.length > MAX_CHAT_IMAGES) {
    return { ok: false, error: `Limite de ${MAX_CHAT_IMAGES} imagens por mensagem.` };
  }

  const images: ChatImageAttachment[] = [];
  for (const raw of rawImages) {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      return { ok: false, error: "Imagem inválida." };
    }
    const input = raw as {
      name?: unknown;
      mediaType?: unknown;
      data?: unknown;
      sizeBytes?: unknown;
    };
    if (typeof input.name !== "string" || input.name.trim().length === 0) {
      return { ok: false, error: "Imagem sem nome." };
    }
    if (typeof input.mediaType !== "string" || !isChatImageMediaType(input.mediaType)) {
      return { ok: false, error: "Use imagens PNG, JPG, WebP ou GIF." };
    }
    if (typeof input.data !== "string" || input.data.length === 0) {
      return { ok: false, error: "Imagem sem conteúdo." };
    }

    const decodedSize = getDecodedBase64Size(input.data);
    if (decodedSize === null) {
      return { ok: false, error: "Imagem inválida." };
    }
    if (decodedSize > MAX_CHAT_IMAGE_BYTES) {
      return { ok: false, error: "Imagem muito grande." };
    }

    images.push({
      name: input.name.trim(),
      mediaType: input.mediaType,
      data: input.data,
      sizeBytes: decodedSize,
    });
  }

  return { ok: true, images };
}

function getDecodedBase64Size(data: string): number | null {
  const normalized = data.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized) || normalized.length % 4 !== 0) {
    return null;
  }
  const buffer = Buffer.from(normalized, "base64");
  if (buffer.toString("base64").replace(/=+$/, "") !== normalized.replace(/=+$/, "")) {
    return null;
  }
  return buffer.byteLength;
}

function buildUserBlocks(message: {
  text: string;
  images: ChatImageAttachment[];
}): Anthropic.Messages.ContentBlockParam[] {
  const blocks: Anthropic.Messages.ContentBlockParam[] = [];
  if (message.text) {
    blocks.push({ type: "text", text: message.text });
  }
  for (const image of message.images) {
    blocks.push({
      type: "image",
      source: {
        type: "base64",
        media_type: image.mediaType as ChatImageMediaType,
        data: image.data,
      },
    });
  }
  return blocks;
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

type ApprovedToolUse = {
  toolUseId: string;
  toolName: string;
  toolInput: unknown;
  assistantMessageId: string;
};

function extractApprovedToolUse(metadata: Record<string, unknown> | null): ApprovedToolUse | null {
  if (!metadata || metadata.source !== "tool_approval") return null;
  if (typeof metadata.tool_use_id !== "string") return null;
  if (typeof metadata.tool_name !== "string") return null;
  if (typeof metadata.assistant_message_id !== "string") return null;
  return {
    toolUseId: metadata.tool_use_id,
    toolName: metadata.tool_name,
    toolInput: metadata.tool_input,
    assistantMessageId: metadata.assistant_message_id,
  };
}

async function executeApprovedToolUse(input: {
  approvedToolUse: ApprovedToolUse;
  workspaceId: string;
  hubspotConnectionId: string | null;
  userId: string;
  taskId: string;
  initiativeId: string;
  emit: (event: ChatEvent) => void;
}): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const toolInput =
    typeof input.approvedToolUse.toolInput === "object" && input.approvedToolUse.toolInput !== null
      ? { ...(input.approvedToolUse.toolInput as Record<string, unknown>), dry_run: false }
      : { dry_run: false };

  const ctx = {
    workspaceId: input.workspaceId,
    hubspotConnectionId: input.hubspotConnectionId,
    userId: input.userId,
    taskId: input.taskId,
    initiativeId: input.initiativeId,
    claudeMessageId: input.approvedToolUse.assistantMessageId,
  };
  const result = await executeToolUse({
    toolUse: {
      id: input.approvedToolUse.toolUseId,
      name: input.approvedToolUse.toolName,
      input: toolInput,
    },
    ctx,
    catalog: buildToolCatalog(ctx),
  });

  input.emit({
    type: "tool_executed",
    tool_use_id: input.approvedToolUse.toolUseId,
    name: input.approvedToolUse.toolName,
    input: toolInput,
    assistantMessageId: input.approvedToolUse.assistantMessageId,
    result: result.block.content,
    is_error: result.isError,
    durationMs: result.durationMs,
    toolPolicy: result.toolPolicy,
    pendingApproval: result.pendingApproval,
  });

  const { data: syntheticRow, error } = await supabase
    .from("messages")
    .insert({
      task_id: input.taskId,
      role: "user",
      content: [result.block] as never,
      synthetic: true,
    })
    .select("id")
    .single();

  if (error || !syntheticRow) {
    input.emit({
      type: "error",
      code: "synthetic_persist_failed",
      message: error?.message ?? "unknown",
    });
    return;
  }

  input.emit({
    type: "turn_persisted",
    messageId: syntheticRow.id,
    role: "user",
    synthetic: true,
  });
  input.emit({ type: "done", rounds: 1 });
}
