import { FlagBanners } from "@/components/primitives/banners";
import { Logo } from "@/components/primitives/logo";
import { cn } from "@/lib/utils";

/**
 * Mobile-first frame for subscriber and deal pages (design.md §5: 375 px first).
 * `width="wide"` is for the landing page.
 */
export function PublicShell({
  children,
  brand,
  right,
  flags,
  width = "narrow",
  footer = true,
}: {
  children: React.ReactNode;
  brand?: React.ReactNode;
  right?: React.ReactNode;
  flags?: { testnet?: boolean; demo?: boolean };
  width?: "narrow" | "wide";
  footer?: boolean;
}) {
  const w = width === "narrow" ? "max-w-[440px]" : "max-w-6xl";
  return (
    <div className="flex min-h-dvh flex-col">
      <FlagBanners testnet={flags?.testnet} demo={flags?.demo} />
      <header className={cn("mx-auto flex w-full items-center justify-between gap-3 px-4 pt-4 pb-2", w)}>
        {brand ?? <Logo />}
        {right}
      </header>
      <main className={cn("mx-auto grid w-full flex-1 content-start gap-3.5 px-4 pt-2 pb-10", w)}>{children}</main>
      {footer && (
        <footer className={cn("mx-auto w-full px-4 pb-8 text-center text-xs text-ink-3", w)}>
          Built on Zcash testnet · shielded payments · no card, no account
        </footer>
      )}
    </div>
  );
}
