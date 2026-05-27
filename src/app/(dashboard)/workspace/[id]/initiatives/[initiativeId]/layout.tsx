import { notFound } from "next/navigation";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";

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

  return children;
}
