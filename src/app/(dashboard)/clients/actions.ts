"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@clerk/nextjs/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CreateClientState = { ok: boolean; error?: string };

export async function createClient(
  _prev: CreateClientState,
  formData: FormData,
): Promise<CreateClientState> {
  const name = (formData.get("name") as string | null)?.trim();
  if (!name) return { ok: false, error: "Name is required" };

  const user = await currentUser();
  if (!user) return { ok: false, error: "Not signed in" };

  const supabase = await createSupabaseServerClient();

  const { error: upsertErr } = await supabase.from("users").upsert({
    id: user.id,
    email: user.primaryEmailAddress?.emailAddress ?? "",
    name: user.fullName ?? user.firstName ?? null,
    avatar_url: user.imageUrl ?? null,
  });
  if (upsertErr) {
    return { ok: false, error: `User upsert: ${upsertErr.message}` };
  }

  const { error: insertErr } = await supabase.from("clients").insert({
    name,
    created_by: user.id,
  });
  if (insertErr) {
    return { ok: false, error: `Client insert: ${insertErr.message}` };
  }

  revalidatePath("/clients");
  return { ok: true };
}
