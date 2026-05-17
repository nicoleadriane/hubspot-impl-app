import type { Metadata } from "next";
import Script from "next/script";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

export const metadata: Metadata = {
  title: "HubSpot Implementation Workspace",
  description:
    "Workspace app for managing HubSpot implementations — one space per client, one conversation per task.",
};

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
        <body className="min-h-screen flex flex-col">
          <Script id="theme-init" strategy="beforeInteractive">
            {themeInitScript}
          </Script>
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}
