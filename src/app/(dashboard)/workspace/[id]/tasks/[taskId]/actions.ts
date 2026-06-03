"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadWorkspaceBundle } from "@/lib/workspace/load-workspace-bundle";
import {
  findTemplate,
  formatToday,
  renderTemplate,
  type AutoVars,
} from "@/lib/claude/prompt-templates";
import { validateTaskModel } from "@/lib/claude/providers";
import { listHubspotPortals } from "@/lib/workspace/hubspot-portals";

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

  const admin = createSupabaseAdminClient();
  const { data: task, error: taskErr } = await admin
    .from("tasks")
    .select("id, workspace_id, initiative_id")
    .eq("id", input.taskId)
    .maybeSingle();

  if (taskErr) return { ok: false, error: taskErr.message };
  if (!task || task.workspace_id !== input.workspaceId) {
    return { ok: false, error: "Task não encontrada." };
  }

  const { error } = await admin
    .from("tasks")
    .update({ status: input.status })
    .eq("id", task.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/workspace/${input.workspaceId}/tasks/${input.taskId}`);
  revalidatePath(`/workspace/${input.workspaceId}/initiatives/${task.initiative_id}`);
  revalidatePath(`/workspace/${input.workspaceId}/initiatives/${task.initiative_id}/tasks`);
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

  const result = await loadWorkspaceBundle({ workspaceId: input.workspaceId });
  if (!result.ok) return { ok: false, error: "Sem permissão para este workspace." };
  const { user, bundle } = result;

  const autoVars: AutoVars = {
    client_name: bundle.client?.name ?? bundle.workspace.name,
    hub_domain: bundle.hubspot?.hub_domain ?? "(não conectado)",
    today: formatToday(),
    user_name: user.name ?? user.email,
  };

  const rendered = renderTemplate(template, {
    ...autoVars,
    ...input.params,
  });

  return { ok: true, rendered, templateId: template.id };
}

// Inline model selector on the chat header. The empty string clears the
// override so resolution falls back to the Initiative's default_model. The
// new model must belong to the Initiative's current provider — mismatch is
// rejected here, even though the UI dropdown should already filter.
export async function updateTaskModelAction(input: {
  workspaceId: string;
  taskId: string;
  model: string; // empty string = clear
}): Promise<UpdateTaskResult> {
  const access = await requireWorkspaceMember(input.workspaceId);
  if (!access.ok) return { ok: false, error: "Sem permissão para este workspace." };

  const supabase = await createSupabaseServerClient();

  const { data: task } = await supabase
    .from("tasks")
    .select("workspace_id, initiative_id, initiatives!inner(preferred_provider)")
    .eq("id", input.taskId)
    .maybeSingle<{
      workspace_id: string;
      initiative_id: string;
      initiatives: { preferred_provider: string };
    }>();
  if (!task || task.workspace_id !== input.workspaceId) {
    return { ok: false, error: "Task não encontrada." };
  }

  if (input.model !== "") {
    const validation = validateTaskModel({
      model: input.model,
      lockedProvider: task.initiatives.preferred_provider,
    });
    if (!validation.ok) return { ok: false, error: validation.error };
  }

  const { error } = await supabase
    .from("tasks")
    .update({ preferred_model: input.model === "" ? null : input.model })
    .eq("id", input.taskId);

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/workspace/${input.workspaceId}/tasks/${input.taskId}`);
  revalidatePath(`/workspace/${input.workspaceId}/initiatives/${task.initiative_id}`);
  return { ok: true };
}

export async function updateTaskHubspotPortalAction(input: {
  workspaceId: string;
  taskId: string;
  hubspotConnectionId: string;
}): Promise<UpdateTaskResult> {
  const access = await requireWorkspaceMember(input.workspaceId);
  if (!access.ok) return { ok: false, error: "Sem permissão para este workspace." };

  const admin = createSupabaseAdminClient();
  const { data: task, error: taskErr } = await admin
    .from("tasks")
    .select("id, workspace_id, initiative_id")
    .eq("id", input.taskId)
    .maybeSingle();

  if (taskErr) return { ok: false, error: taskErr.message };
  if (!task || task.workspace_id !== input.workspaceId) {
    return { ok: false, error: "Task não encontrada." };
  }

  const activePortals = (await listHubspotPortals(input.workspaceId)).filter(
    (portal) => !portal.revokedAt,
  );
  const selectedPortal = activePortals.find(
    (portal) => portal.id === input.hubspotConnectionId,
  );
  if (!selectedPortal) {
    return { ok: false, error: "Portal HubSpot inválido para este cliente." };
  }

  const { error } = await admin
    .from("tasks")
    .update({ hubspot_connection_id: selectedPortal.id })
    .eq("id", task.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/workspace/${input.workspaceId}/tasks/${input.taskId}`);
  revalidatePath(`/workspace/${input.workspaceId}/initiatives/${task.initiative_id}`);
  return { ok: true };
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
