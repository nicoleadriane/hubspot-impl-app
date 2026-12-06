import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { SidebarNav } from "@/components/ui/sidebar-nav";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen grid grid-cols-[232px_1fr] grid-rows-[56px_1fr] bg-bg">
      <div className="row-span-2 bg-surface border-r border-border flex flex-col">
        <Link
          href="/clients"
          className="h-14 flex items-center gap-2.5 px-4 border-b border-border font-semibold text-[15px]"
        >
          <span
            aria-hidden
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-accent-text text-xs font-bold"
          >
            IC
          </span>
          Implementation Copilot
        </Link>
        <aside className="flex-1 overflow-auto p-3">
          <SidebarNav />
        </aside>
      </div>

      <header className="bg-surface border-b border-border flex items-center justify-end gap-3 px-6">
        <ThemeToggle />
        <UserButton />
      </header>

      <main className="min-w-0 p-6 overflow-auto">{children}</main>
    </div>
  );
}
