import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Initiative, InitiativeResult } from "./types";

// Fetches one Initiative by id. RLS gates visibility.
export async function getInitiative(input: {
  initiativeId: string;
}): Promise<InitiativeResult<Initiative>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("initiatives")
    .select("*")
    .eq("id", input.initiativeId)
    .maybeSingle();

  if (error) {
    return { ok: false, error: { kind: "db_error", message: error.message } };
  }
  if (!data) {
    return { ok: false, error: { kind: "not_found" } };
  }
  return { ok: true, data };
}
