"use client";

import { useEffect } from "react";
import { useThemeStore } from "@/lib/stores/theme.store";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const scheme = useThemeStore((s) => s.scheme);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = scheme;
    root.style.colorScheme = scheme;
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) =>
        meta.setAttribute("content", scheme === "dark" ? "#0b0f14" : "#f3f5f8")
      );
  }, [scheme]);

  return <>{children}</>;
}
