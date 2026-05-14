import { ThemeToggle } from "@/components/ui/theme-toggle";
import { BackButton } from "@/components/ui/nav-buttons";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-4 relative">
      <div className="absolute top-3 left-3">
        <BackButton />
      </div>
      <div className="absolute top-3 right-3">
        <ThemeToggle />
      </div>
      {children}
    </div>
  );
}
