import { FlaskConical, TestTubeDiagonal, Database } from "lucide-react";
import { USE_MOCKS } from "@/lib/config";
import { cn } from "@/lib/utils";

/** F-DEMO-1 and design.md §6: always say when money is testnet, simulated or mock. */
function Bar({ icon: Icon, children, className }: { icon: typeof FlaskConical; children: React.ReactNode; className?: string }) {
  return (
    <div role="note" className={cn("flex items-center justify-center gap-2 px-4 py-1.5 text-center text-xs text-ink-2", className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </div>
  );
}

export function TestnetBanner({ className }: { className?: string }) {
  return (
    <Bar icon={TestTubeDiagonal} className={cn("border-b border-stroke bg-glass", className)}>
      Zcash <b className="font-medium text-ink">testnet</b>: test coins, no real money.
    </Bar>
  );
}

export function DemoBanner({ className }: { className?: string }) {
  return (
    <Bar icon={FlaskConical} className={cn("border-b border-dashed border-warn/50 bg-warn/10 text-warn", className)}>
      Demo mode: payments are simulated.
    </Bar>
  );
}

export function MockBanner({ className }: { className?: string }) {
  return (
    <Bar icon={Database} className={cn("border-b border-dashed border-stroke-strong", className)}>
      Preview with sample data. Nothing here touches a wallet.
    </Bar>
  );
}

/** The right set of banners for a response's flags. */
export function FlagBanners({ testnet, demo }: { testnet?: boolean; demo?: boolean }) {
  return (
    <div className="no-print">
      {USE_MOCKS && <MockBanner />}
      {demo && <DemoBanner />}
      {testnet && <TestnetBanner />}
    </div>
  );
}
