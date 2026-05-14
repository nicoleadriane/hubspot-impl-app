import Link from "next/link";
import { Show } from "@clerk/nextjs";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export default function Home() {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-4">
      <Panel title="HubSpot Implementation Workspace" className="w-full max-w-xl">
        <div className="flex flex-col gap-4">
          <p>
            Workspace app for managing HubSpot implementations — one space per
            client, one conversation per task.
          </p>

          <Show when="signed-out">
            <div className="flex flex-wrap gap-2">
              <Link href="/login">
                <Button type="button">Log in</Button>
              </Link>
              <Link href="/register">
                <Button type="button">Register</Button>
              </Link>
            </div>
          </Show>

          <Show when="signed-in">
            <div className="flex flex-wrap gap-2">
              <Link href="/clients">
                <Button type="button">Clients</Button>
              </Link>
              <Link href="/workspace/demo">
                <Button type="button">Workspace · demo</Button>
              </Link>
              <Link href="/tasks/demo">
                <Button type="button">Task · demo</Button>
              </Link>
            </div>
          </Show>

          <div className="pt-2 border-t border-t-border-dark flex items-center justify-between">
            <span className="text-text-disabled">Theme</span>
            <ThemeToggle />
          </div>
        </div>
      </Panel>
    </div>
  );
}
