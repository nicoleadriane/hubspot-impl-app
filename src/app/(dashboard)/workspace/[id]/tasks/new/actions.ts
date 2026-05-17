"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateTaskTitle } from "@/lib/claude/helpers/generate-task-title";

export type CreateTaskState = { ok: boolean; error?: string };

const MAX_TITLE_LENGTH = 100;

export async function createTaskAction(
  _prev: CreateTaskState,
  formData: FormData,
): Promise<CreateTaskState> {
  const workspaceId = formData.get("workspaceId");
  if (typeof workspaceId !== "string" || !workspaceId) {
    return { ok: false, error: "Workspace inválido." };
  }

  let title = (formData.get("title") ?? "").toString().trim();
  const description = (formData.get("description") ?? "").toString().trim() || null;

  if (!title && !description) {
    return { ok: false, error: "Informe ao menos um título ou um escopo." };
  }

  // Auto-generate a title from the description when the user only filled
  // the scope. Falls back to a truncated description if the helper fails.
  if (!title && description) {
    const result = await generateTaskTitle({ description });
    title = result.ok ? result.title : description.slice(0, 60);
  }

  if (title.length > MAX_TITLE_LENGTH) {
    title = title.slice(0, MAX_TITLE_LENGTH);
  }

  const access = await requireWorkspaceMember(workspaceId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para este workspace." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      workspace_id: workspaceId,
      title,
      description,
      status: "open",
      created_by: access.user.id,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, error: `Falha ao criar task: ${error?.message ?? "?"}` };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  redirect(`/workspace/${workspaceId}/tasks/${data.id}`);
}
