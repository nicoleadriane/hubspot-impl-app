import { notFound } from "next/navigation";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import {
  HUBSPOT_PORTAL_TYPE_LABELS,
  getDefaultHubspotPortal,
} from "@/lib/workspace/hubspot-portals";
import { WorkspacePortalStrip } from "./_components/workspace-portal-strip";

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

  const portal = await getDefaultHubspotPortal(id);

  return (
    <div className="space-y-3">
      {portal && (
        <WorkspacePortalStrip
          defaultPortal={{
            label: portal.displayName ?? portal.hubDomain ?? `Hub ID ${portal.hubId}`,
            typeLabel: HUBSPOT_PORTAL_TYPE_LABELS[portal.portalType] ?? portal.portalType,
            hubId: portal.hubId,
          }}
        />
      )}
      {children}
    </div>
  );
}
