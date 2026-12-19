"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Dark (default) ↔ light. The icon follows the class on <html>, so it never flashes before hydration. */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useT(common);
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme !== "light";
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(className)}
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? t("nav.toLight") : t("nav.toDark")}
      suppressHydrationWarning
    >
      <Sun className="hidden size-[18px] [.dark_&]:block" aria-hidden />
      <Moon className="block size-[18px] [.dark_&]:hidden" aria-hidden />
    </Button>
  );
}
