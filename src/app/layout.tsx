import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

export const metadata: Metadata = {
  title: "HubSpot Implementation Workspace",
  description:
    "Workspace app for managing HubSpot implementations — one space per client, one conversation per task.",
};

// Sets data-theme on <html> BEFORE the first paint to prevent a flash of
// the wrong theme during hydration. Has to live in <head> as a plain
// <script> + dangerouslySetInnerHTML — next/script + JSX <Script> trips
// React 19's "scripts inside React components are never executed" warning
// because that warning fires on JSX-rendered script tags regardless of the
// next/script wrapper.
const themeInitScript = `(() => {
  try {
    const stored = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = stored ?? (prefersDark ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
  } catch (_) {
    document.documentElement.dataset.theme = 'light';
  }
})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <ClerkProvider>
      <html lang="pt-BR" suppressHydrationWarning>
        <head>
          <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        </head>
        <body className="min-h-screen flex flex-col">{children}</body>
      </html>
    </ClerkProvider>
  );
}
