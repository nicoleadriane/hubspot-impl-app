import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ContextFileMetadata, ContextResult } from "./types";

// Lists every Context File of a Workspace, most recent first. Returned rows
// are pure metadata — no blob content. Used by the workspace UI and (in a
// future task slice) by the Context Catalog prepended to a Task's system
// prompt so Claude knows what files exist before deciding which to read.
//
// RLS handles visibility: only Workspace Members see rows. Non-members get
// an empty array, indistinguishable from "no files yet".
export async function listContextFiles(input: {
  workspaceId: string;
}): Promise<ContextResult<ContextFileMetadata[]>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("workspace_context_files")
    .select("*")
    .eq("workspace_id", input.workspaceId)
    .order("uploaded_at", { ascending: false });

  if (error) {
    return { ok: false, error: { kind: "metadata_error", message: error.message } };
  }
  return { ok: true, data: data ?? [] };
}
