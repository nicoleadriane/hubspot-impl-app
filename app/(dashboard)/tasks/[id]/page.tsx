import { Panel } from "@/components/ui/panel";

type Params = { id: string };

export default async function TaskPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id } = await params;
  return (
    <Panel title={`Task · ${id}`} className="w-full">
      <p className="text-text-disabled">
        Task placeholder. Conversation with Claude will live here.
      </p>
    </Panel>
  );
}
