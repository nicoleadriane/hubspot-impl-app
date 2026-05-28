import { notFound, redirect } from "next/navigation";
import { requireTaskMember } from "@/lib/auth/require-task-member";

type Params = { id: string; taskId: string };

export default async function TaskRedirectPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id: workspaceId, taskId } = await params;
  const access = await requireTaskMember(taskId);
  if (!access.ok) notFound();
  if (access.task.workspace_id !== workspaceId) notFound();

  redirect(
    `/workspace/${workspaceId}/initiatives/${access.task.initiative_id}?chat=${taskId}`,
  );
}
