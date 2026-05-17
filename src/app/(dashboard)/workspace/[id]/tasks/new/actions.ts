"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  const title = (formData.get("title") ?? "").toString().trim();
  if (!title) {
    return { ok: false, error: "O título da task é obrigatório." };
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return { ok: false, error: `Título excede ${MAX_TITLE_LENGTH} caracteres.` };
  }

  const description = (formData.get("description") ?? "").toString().trim() || null;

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
