import { listWorkspaceMembers } from "@/lib/workspace-members/list-members";
import { listPendingInvitations } from "@/lib/workspace-members/list-invitations";
import { Panel } from "@/components/ui/panel";
import { MemberActions } from "./member-actions";

// Server Component — fetches members + pending invites for the workspace and
// renders the panel. The interactive bits (form, remove, revoke) live in
// MemberActions (client). Non-Owner members see the read-only list; the
// `isOwner` flag toggles edit affordances.
export async function MembersPanel({
  workspaceId,
  isOwner,
}: {
  workspaceId: string;
  isOwner: boolean;
}) {
  const [membersResult, invitationsResult] = await Promise.all([
    listWorkspaceMembers({ workspaceId }),
    listPendingInvitations({ workspaceId }),
  ]);

  const members = membersResult.ok ? membersResult.data : [];
  const invitations = invitationsResult.ok ? invitationsResult.data : [];

  return (
    <Panel title="Membros">
      <p className="text-text-disabled text-[11px] mb-3">
        Quem tem acesso a este workspace. {isOwner ? "Você é o Owner — pode convidar e remover." : "Você é Member."}
      </p>

      <MemberActions
        workspaceId={workspaceId}
        members={members}
        invitations={invitations}
        isOwner={isOwner}
      />
    </Panel>
  );
}
