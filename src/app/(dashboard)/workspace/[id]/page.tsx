import { Panel } from "@/components/ui/panel";

type Params = { id: string };

export default async function WorkspacePage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id } = await params;
  return (
    <Panel title={`Workspace · ${id}`} className="w-full">
      <p className="text-text-disabled">
        Workspace placeholder. Tasks, files, and HubSpot context will live here.
      </p>
    </Panel>
  );
}
