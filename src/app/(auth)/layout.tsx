import Link from "next/link";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-4 relative">
      <Link
        href="/"
        className="absolute top-4 left-4 text-sm text-text-muted hover:text-text-primary"
      >
        ← Início
      </Link>
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      {children}
    </div>
  );
}
