import { notFound } from "next/navigation";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { INITIATIVE_FILE_CATEGORIES } from "@/lib/initiative-files/types";
import { InitiativeSidebar } from "./_components/initiative-sidebar";

// =============================================================================
// Initiative layout — provides a local sidebar with the Initiative's sections
// (Visão geral / Tasks / Entradas / Investigação / Entregas / Test-data) and
// renders the active sub-page in the right column. Counts are computed once
// here and passed down to the sidebar so each section item shows volume at a
// glance.
//
// Auth runs once at the layout level; sub-pages can still re-check if they
// need the Initiative row, but RLS gates them all the same.
// =============================================================================

type Params = { id: string; initiativeId: string };

export default async function InitiativeLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<Params>;
}) {
  const { id: workspaceId, initiativeId } = await params;

  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) notFound();
  if (access.initiative.workspace_id !== workspaceId) notFound();
  const initiative = access.initiative;

  // Counts only — full data lives in each sub-page's loader.
  const supabase = await createSupabaseServerClient();
  const [{ count: tasksCount }, filesResult] = await Promise.all([
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("initiative_id", initiativeId),
    supabase
      .from("initiative_files")
      .select("category")
      .eq("initiative_id", initiativeId),
  ]);

  const byCategory: Record<string, number> = Object.fromEntries(
    INITIATIVE_FILE_CATEGORIES.map((c) => [c, 0]),
  );
  for (const row of filesResult.data ?? []) {
    byCategory[row.category] = (byCategory[row.category] ?? 0) + 1;
  }

  return (
    <div className="grid grid-cols-[240px_1fr] gap-4 w-full">
      <InitiativeSidebar
        workspaceId={workspaceId}
        initiativeId={initiativeId}
        initiativeName={initiative.name}
        status={initiative.status}
        counts={{ tasks: tasksCount ?? 0, byCategory }}
      />
      <div className="space-y-4 min-w-0">{children}</div>
    </div>
  );
}
