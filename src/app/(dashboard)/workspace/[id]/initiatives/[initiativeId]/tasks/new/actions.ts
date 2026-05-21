"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateTaskTitle } from "@/lib/claude/helpers/generate-task-title";
import { isModelValidForProvider, isProviderId } from "@/lib/claude/providers";

export type CreateTaskState = { ok: boolean; error?: string };

const MAX_TITLE_LENGTH = 100;

// Tasks are now created INSIDE an Initiative. workspace_id stays denormalized
// on the row (matches CONTEXT.md invariant) and is derived from the
// Initiative the form points to — never trusted from the form input.
export async function createTaskAction(
  _prev: CreateTaskState,
  formData: FormData,
): Promise<CreateTaskState> {
  const initiativeId = formData.get("initiativeId");
  if (typeof initiativeId !== "string" || !initiativeId) {
    return { ok: false, error: "Iniciativa inválida." };
  }

  let title = (formData.get("title") ?? "").toString().trim();
  const description = (formData.get("description") ?? "").toString().trim() || null;
  const preferredModelRaw = formData.get("preferred_model");
  const preferredModel =
    typeof preferredModelRaw === "string" && preferredModelRaw ? preferredModelRaw : null;

  if (!title && !description) {
    return { ok: false, error: "Informe ao menos um título ou um escopo." };
  }

  if (!title && description) {
    const result = await generateTaskTitle({ description });
    title = result.ok ? result.title : description.slice(0, 60);
  }
  if (title.length > MAX_TITLE_LENGTH) {
    title = title.slice(0, MAX_TITLE_LENGTH);
  }

  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para esta iniciativa." };
  }
  const workspaceId = access.initiative.workspace_id;

  // Validate preferred_model against the Initiative's current provider.
  // Mismatch is rejected at form-submit time (the UI dropdown should already
  // filter, but a hand-crafted POST would slip through without this).
  if (preferredModel) {
    const providerId = access.initiative.preferred_provider;
    if (!isProviderId(providerId)) {
      return { ok: false, error: `Provider inválido na iniciativa: ${providerId}` };
    }
    if (!isModelValidForProvider(providerId, preferredModel)) {
      return {
        ok: false,
        error: `Modelo ${preferredModel} não pertence ao provider ${providerId} desta iniciativa.`,
      };
    }
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      initiative_id: initiativeId,
      workspace_id: workspaceId,
      title,
      description,
      status: "open",
      created_by: access.user.id,
      preferred_model: preferredModel,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, error: `Falha ao criar task: ${error?.message ?? "?"}` };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  revalidatePath(`/workspace/${workspaceId}/initiatives/${initiativeId}`);
  redirect(`/workspace/${workspaceId}/tasks/${data.id}`);
}
