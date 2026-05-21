import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Initiative, InitiativeResult } from "./types";

// Lists every Initiative of a Workspace. RLS handles visibility — non-members
// get an empty array indistinguishable from "no Initiatives yet".
// Order: `open` first, then `done`, then `archived`; within each group, most
// recently updated first. This matches what callers want by default (active
// work surfaces; archived history sinks to the bottom).
export async function listInitiatives(input: {
  workspaceId: string;
}): Promise<InitiativeResult<Initiative[]>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("initiatives")
    .select("*")
    .eq("workspace_id", input.workspaceId)
    .order("updated_at", { ascending: false });

  if (error) {
    return { ok: false, error: { kind: "db_error", message: error.message } };
  }

  // Custom status ordering in JS (Postgres doesn't easily encode this).
  const rank: Record<string, number> = { open: 0, done: 1, archived: 2 };
  const sorted = (data ?? []).slice().sort((a, b) => {
    const diff = (rank[a.status] ?? 99) - (rank[b.status] ?? 99);
    if (diff !== 0) return diff;
    return b.updated_at.localeCompare(a.updated_at);
  });

  return { ok: true, data: sorted };
}
