"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
