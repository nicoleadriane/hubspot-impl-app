import { notFound } from "next/navigation";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// =============================================================================
// Workspace layout — owns the sticky "Open Portal" strip that follows the
// user across every route under /workspace/[id]/* (home, Initiative, chat,
// files). Loads just hub_id (admin query, RLS bypass) so a member browsing
// the workspace always sees the link without each page re-querying.
//
// Auth flows through requireWorkspaceMember — child pages still call their
// own loaders (loadWorkspaceBundle, requireInitiativeMember, etc.) because
// Next.js layouts and pages execute independently and React doesn't pass
// server-side data through. Slight duplication of the auth roundtrip is
// acceptable; the alternative (passing data via context or props) doesn't
// exist cleanly in the App Router.
// =============================================================================

type Params = { id: string };

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<Params>;
}) {
  const { id } = await params;
  const access = await requireWorkspaceMember(id);
  if (!access.ok) notFound();

  // Hub id for the portal link. Admin client because hubspot_connections is
  // service-role only (CONTEXT.md invariant). revoked_at gating mirrors the
  // Active HubSpot Connection projection in the Workspace Bundle.
  const admin = createSupabaseAdminClient();
  const { data: connection } = await admin
    .from("hubspot_connections")
    .select("hub_id, hub_domain, revoked_at")
    .eq("workspace_id", id)
    .maybeSingle();
  const portal = connection && !connection.revoked_at
    ? { hub_id: connection.hub_id, hub_domain: connection.hub_domain }
    : null;

  return (
    <div className="space-y-3">
      {portal && (
        <div className="sticky top-0 z-30 bg-surface border border-border-darker px-3 py-1.5 flex items-center justify-between text-[11px] shadow-sm">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-text-disabled shrink-0">Portal HubSpot:</span>
            <span className="font-mono truncate" title={portal.hub_domain ?? portal.hub_id}>
              {portal.hub_domain ?? `Hub ID ${portal.hub_id}`}
            </span>
          </div>
          <a
            href={`https://app.hubspot.com/contacts/${portal.hub_id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 ml-3 px-2 py-0.5 bg-surface-raised border border-border-darker hover:bg-accent hover:text-accent-text"
          >
            Abrir Portal ↗
          </a>
        </div>
      )}
      {children}
    </div>
  );
}
