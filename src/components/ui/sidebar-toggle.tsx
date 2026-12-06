"use client";

import { useSyncExternalStore } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

// State lives on <html data-sidebar> (set before paint by the init script in
// app/layout.tsx) and in localStorage "sidebar", like the theme toggle.
function subscribe(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-sidebar"],
  });
  return () => observer.disconnect();
}

function getSnapshot(): boolean {
  return document.documentElement.dataset.sidebar === "collapsed";
}

function getServerSnapshot(): boolean {
  return false;
}

export function SidebarToggle() {
  const collapsed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggle = () => {
    const root = document.documentElement;
    if (collapsed) {
      delete root.dataset.sidebar;
      localStorage.removeItem("sidebar");
    } else {
      root.dataset.sidebar = "collapsed";
      localStorage.setItem("sidebar", "collapsed");
    }
  };

  const label = collapsed ? "Expandir menu" : "Recolher menu";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      aria-expanded={!collapsed}
      title={label}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-text-muted hover:bg-surface-raised hover:text-text-primary transition-colors"
    >
      {collapsed ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}
    </button>
  );
}
