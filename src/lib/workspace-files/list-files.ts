import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { InitiativeStatus } from "@/lib/initiatives/types";
import type {
  FileResult,
  WorkspaceFile,
  WorkspaceFileWithInitiative,
} from "./types";

// =============================================================================
// listFiles — single read path for the three legacy queries:
//
//   Workspace page Context Panel  → filter "workspace_level_only"
//   Initiative page file panels   → filter "initiative" + initiativeId
//   Chat Catalog (system prompt)  → no filter (every File in the Workspace
//                                   with Initiative metadata joined)
//
// Default (no filter) always carries the LEFT JOIN against `initiatives` so
// the Catalog gets `initiative_name` + `initiative_status` per ADR 0005's
// "uniform Catalog entry" decision. Callers that only need the row shape
// (Workspace page, Initiative page) ignore the `initiative` field.
//
// Sorted: most recent first. RLS gates visibility — non-Members see [].
// =============================================================================

export type ListFilesFilter =
  | { kind: "workspace_level_only" }
  | { kind: "initiative"; initiativeId: string };

export async function listFiles(input: {
  workspaceId: string;
  filter?: ListFilesFilter;
}): Promise<FileResult<WorkspaceFileWithInitiative[]>> {
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("workspace_files")
    .select("*, initiative:initiatives(id, name, status)")
    .eq("workspace_id", input.workspaceId)
    .order("uploaded_at", { ascending: false });

  if (input.filter?.kind === "workspace_level_only") {
    query = query.is("initiative_id", null);
  } else if (input.filter?.kind === "initiative") {
    query = query.eq("initiative_id", input.filter.initiativeId);
  }

  const { data, error } = await query;
  if (error) {
    return { ok: false, error: { kind: "metadata_error", message: error.message } };
  }

  // PostgREST's typing for foreign-table embeds isn't always tight; normalise
  // `initiative` into the shape the rest of the app expects, with null when
  // the file is Workspace-level.
  const normalised: WorkspaceFileWithInitiative[] = (data ?? []).map((row) => {
    const { initiative, ...rest } = row as WorkspaceFile & {
      initiative: { id: string; name: string; status: InitiativeStatus } | null;
    };
    return { ...rest, initiative: initiative ?? null };
  });

  return { ok: true, data: normalised };
}
