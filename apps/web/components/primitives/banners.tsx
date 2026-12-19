"use client";

import { Database, FlaskConical, TestTubeDiagonal } from "lucide-react";
import { USE_MOCKS } from "@/lib/config";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useNetwork } from "./network";

/*
 * Always say when money is testnet, simulated or sample data (F-DEMO-1). Thin bars above the header:
 * white text and an icon, a dashed line for demo and sample data. No amber.
 */
function Bar({ icon: Icon, children, dashed, className }: { icon: typeof FlaskConical; children: React.ReactNode; dashed?: boolean; className?: string }) {
  return (
    <div
      role="note"
      className={cn(
        "flex min-h-8 items-start justify-start gap-2 border-b px-gutter py-1.5 text-left text-small text-ink-2 sm:items-center sm:justify-center sm:text-center",
        dashed ? "border-dashed border-stroke-strong" : "border-stroke",
        className,
      )}
    >
      <Icon className="mt-[0.2em] size-3.5 shrink-0 text-ink sm:mt-0" aria-hidden />
      <span className="text-pretty">{children}</span>
    </div>
  );
}

export function TestnetBanner({ className }: { className?: string }) {
  const t = useT(common);
  return (
    <Bar icon={TestTubeDiagonal} className={cn("bg-glass", className)}>
      {t("banner.testnet")}
    </Bar>
  );
}

export function DemoBanner({ className }: { className?: string }) {
  const t = useT(common);
  return (
    <Bar icon={FlaskConical} dashed className={cn("bg-glass-strong text-ink", className)}>
      {t("banner.demo")}
    </Bar>
  );
}

export function MockBanner({ className }: { className?: string }) {
  const t = useT(common);
  return (
    <Bar icon={Database} dashed className={className}>
      {t("banner.mock")}
    </Bar>
  );
}

/**
 * The right set of banners. With no props it reads the network and demo flag from /api/health
 * (NetworkProvider); pass a response's flags to follow that response instead.
 */
export function FlagBanners({ testnet, demo, className }: { testnet?: boolean; demo?: boolean; className?: string }) {
  const net = useNetwork();
  const isTestnet = testnet ?? net.testnet;
  const isDemo = demo ?? net.demo;
  return (
    <div className={cn("no-print", className)}>
      {USE_MOCKS && <MockBanner />}
      {isDemo && <DemoBanner />}
      {isTestnet && <TestnetBanner />}
    </div>
  );
}
