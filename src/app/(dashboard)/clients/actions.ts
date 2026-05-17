"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/require-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CreateClientState = { ok: boolean; error?: string };

export async function createClient(
  _prev: CreateClientState,
  formData: FormData,
): Promise<CreateClientState> {
  const name = (formData.get("name") as string | null)?.trim();
  if (!name) return { ok: false, error: "Name is required" };

  const userResult = await requireUser();
  if (!userResult.ok) {
    if (userResult.reason === "not_signed_in") return { ok: false, error: "Not signed in" };
    return { ok: false, error: `User upsert: ${userResult.message}` };
  }

  const supabase = await createSupabaseServerClient();
  const { error: insertErr } = await supabase.from("clients").insert({
    name,
    created_by: userResult.user.id,
  });
  if (insertErr) return { ok: false, error: `Client insert: ${insertErr.message}` };

  revalidatePath("/clients");
  return { ok: true };
}

export type DeleteClientResult = { ok: boolean; error?: string };

// Deletes a client and (via ON DELETE CASCADE on workspaces.client_id) the
// entire object graph: workspace, tasks, messages, context files, hubspot
// connection, pending approvals, audit log, usage metrics. RLS restricts
// this to clients.created_by = current user, mirroring clients_delete_creator
// in migration 0001.
export async function deleteClientAction(input: {
  clientId: string;
}): Promise<DeleteClientResult> {
  const userResult = await requireUser();
  if (!userResult.ok) return { ok: false, error: "Não autenticado." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("clients").delete().eq("id", input.clientId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/clients");
  return { ok: true };
}
