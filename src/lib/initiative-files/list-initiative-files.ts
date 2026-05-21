import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { InitiativeFileMetadata, InitiativeFileResult } from "./types";

// Lists every file of a single Initiative. RLS gates visibility.
// Order: uploaded_at descending. UI is the one that groups by category.
export async function listInitiativeFiles(input: {
  initiativeId: string;
}): Promise<InitiativeFileResult<InitiativeFileMetadata[]>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("initiative_files")
    .select("*")
    .eq("initiative_id", input.initiativeId)
    .order("uploaded_at", { ascending: false });

  if (error) {
    return { ok: false, error: { kind: "metadata_error", message: error.message } };
  }
  return { ok: true, data: data ?? [] };
}
