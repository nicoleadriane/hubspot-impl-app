"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  findTemplate,
  formatToday,
  renderTemplate,
  type AutoVars,
} from "@/lib/claude/prompt-templates";

export type UpdateTaskResult = { ok: boolean; error?: string };

const ALLOWED_STATUSES = new Set(["open", "in_progress", "done", "archived"]);

export async function updateTaskStatusAction(input: {
  workspaceId: string;
  taskId: string;
  status: string;
}): Promise<UpdateTaskResult> {
  if (!ALLOWED_STATUSES.has(input.status)) {
    return { ok: false, error: `Status inválido: ${input.status}.` };
  }
  const access = await requireWorkspaceMember(input.workspaceId);
  if (!access.ok) return { ok: false, error: "Sem permissão para este workspace." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("tasks")
    .update({ status: input.status })
    .eq("id", input.taskId);

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/workspace/${input.workspaceId}/tasks/${input.taskId}`);
  return { ok: true };
}

export type RenderTemplateResult =
  | { ok: true; rendered: string; templateId: string }
  | { ok: false; error: string };

// Renders a prompt template server-side (Mustache + auto-vars + params) and
// returns the text the UI should drop into the chat input. The user can edit
// freely before sending — provenance is carried separately via the user
// message `metadata` column (`messages.metadata = { source: "template", ... }`).
export async function renderPromptTemplateAction(input: {
  workspaceId: string;
  templateId: string;
  params: Record<string, string | number>;
}): Promise<RenderTemplateResult> {
  const template = findTemplate(input.templateId);
  if (!template) return { ok: false, error: `Template desconhecido: ${input.templateId}.` };

  const access = await requireWorkspaceMember(input.workspaceId);
  if (!access.ok) return { ok: false, error: "Sem permissão para este workspace." };

  // Validate required parameters before paying for DB roundtrips.
  for (const def of template.parameters ?? []) {
    if (!def.required) continue;
    const raw = input.params[def.name];
    const empty =
      raw === undefined ||
      raw === null ||
      (typeof raw === "string" && raw.trim().length === 0);
    if (empty) return { ok: false, error: `Parâmetro obrigatório ausente: ${def.label}.` };
  }

  const supabase = await createSupabaseServerClient();
  const { data: client } = await supabase
    .from("clients")
    .select("name")
    .eq("id", access.workspace.client_id)
    .maybeSingle();

  // hubspot_connections is service-role only (CONTEXT.md invariant).
  const admin = createSupabaseAdminClient();
  const { data: hsConn } = await admin
    .from("hubspot_connections")
    .select("hub_domain, revoked_at")
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();
  const hubDomain =
    hsConn && !hsConn.revoked_at && hsConn.hub_domain
      ? hsConn.hub_domain
      : "(não conectado)";

  const autoVars: AutoVars = {
    client_name: client?.name ?? access.workspace.name,
    hub_domain: hubDomain,
    today: formatToday(),
    user_name: access.user.name ?? access.user.email,
  };

  const rendered = renderTemplate(template, {
    ...autoVars,
    ...input.params,
  });

  return { ok: true, rendered, templateId: template.id };
}

export async function updateTaskDescriptionAction(input: {
  workspaceId: string;
  taskId: string;
  description: string;
}): Promise<UpdateTaskResult> {
  const access = await requireWorkspaceMember(input.workspaceId);
  if (!access.ok) return { ok: false, error: "Sem permissão para este workspace." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("tasks")
    .update({ description: input.description.trim() || null })
    .eq("id", input.taskId);

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/workspace/${input.workspaceId}/tasks/${input.taskId}`);
  return { ok: true };
}
