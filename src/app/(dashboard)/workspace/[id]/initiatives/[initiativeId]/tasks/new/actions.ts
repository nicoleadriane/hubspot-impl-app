"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateTaskTitle } from "@/lib/claude/helpers/generate-task-title";
import { validateTaskModel } from "@/lib/claude/providers";
import { listHubspotPortals } from "@/lib/workspace/hubspot-portals";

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
  const hubspotConnectionIdRaw = formData.get("hubspotConnectionId");
  const hubspotConnectionId =
    typeof hubspotConnectionIdRaw === "string" && hubspotConnectionIdRaw
      ? hubspotConnectionIdRaw
      : null;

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
  const activePortals = (await listHubspotPortals(workspaceId)).filter(
    (portal) => !portal.revokedAt,
  );
  if (activePortals.length === 0) {
    return { ok: false, error: "Conecte um portal HubSpot antes de criar uma entrega." };
  }

  if (activePortals.length > 1 && !hubspotConnectionId) {
    return { ok: false, error: "Escolha explicitamente o portal desta entrega." };
  }

  const selectedPortal =
    activePortals.length === 1
      ? activePortals[0]
      : (activePortals.find((portal) => portal.id === hubspotConnectionId) ?? null);
  if (!selectedPortal) {
    return { ok: false, error: "Escolha um portal HubSpot válido para esta entrega." };
  }

  // Validate preferred_model against the Initiative's current provider.
  // Mismatch is rejected at form-submit time (the UI dropdown should already
  // filter, but a hand-crafted POST would slip through without this).
  const validation = validateTaskModel({
    model: preferredModel,
    lockedProvider: access.initiative.preferred_provider,
  });
  if (!validation.ok) return { ok: false, error: validation.error };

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
      hubspot_connection_id: selectedPortal.id,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, error: `Falha ao criar task: ${error?.message ?? "?"}` };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  revalidatePath(`/workspace/${workspaceId}/initiatives/${initiativeId}`);
  redirect(`/workspace/${workspaceId}/initiatives/${initiativeId}?chat=${data.id}`);
}
