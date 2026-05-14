import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";

export default function ClientsPage() {
  return (
    <Panel title="Clients" className="w-full">
      <div className="flex items-center justify-between mb-3">
        <p className="text-text-disabled">No clients yet.</p>
        <Button type="button">+ New client</Button>
      </div>
      <table className="w-full border border-border-darker">
        <thead className="bg-surface">
          <tr>
            <Th>Name</Th>
            <Th>HubSpot portal</Th>
            <Th>Workspace</Th>
            <Th>Status</Th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td
              colSpan={4}
              className="p-4 text-center text-text-disabled border-t border-border-dark"
            >
              No data
            </td>
          </tr>
        </tbody>
      </table>
    </Panel>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="text-left px-2 py-1 border-b border-border-darker font-bold">
      {children}
    </th>
  );
}
