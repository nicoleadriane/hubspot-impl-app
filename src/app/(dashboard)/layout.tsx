import Link from "next/link";
import { TitleBar } from "@/components/ui/title-bar";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen grid grid-cols-[220px_1fr] grid-rows-[28px_1fr_20px] bg-bg">
      <header className="col-span-2 row-start-1">
        <TitleBar
          actions={
            <div className="px-1">
              <ThemeToggle />
            </div>
          }
        >
          HubSpot Implementation Workspace
        </TitleBar>
      </header>

      <aside className="row-start-2 bg-surface border-r border-r-border-dark p-2 overflow-auto">
        <nav className="flex flex-col gap-1">
          <SidebarLink href="/clients">Clients</SidebarLink>
          <SidebarLink href="/workspace/demo">Workspace · demo</SidebarLink>
          <SidebarLink href="/tasks/demo">Task · demo</SidebarLink>
        </nav>
      </aside>

      <main className="row-start-2 p-4 overflow-auto">{children}</main>

      <footer className="col-span-2 row-start-3 bg-surface border-t border-t-border-light px-2 text-[11px] flex items-center text-text-disabled">
        Ready
      </footer>
    </div>
  );
}

function SidebarLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="px-2 py-1 text-text-primary hover:bg-accent hover:text-accent-text"
    >
      {children}
    </Link>
  );
}
