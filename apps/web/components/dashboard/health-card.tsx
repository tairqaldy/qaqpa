import type { HealthDTO } from "@/lib/dto";
import { formatZec } from "@/lib/format";
import { GlassCard } from "@/components/primitives/glass-card";
import { StatusDot } from "@/components/primitives/stepper";

export function HealthCard({ health }: { health: HealthDTO }) {
  const ok = health.zecd.ok && (health.escrow?.ok ?? true) && health.overpay.ok;
  const short = health.escrow && Number(health.escrow.spendableZec) < Number(health.escrow.openDealsZec);
  return (
    <GlassCard spotlight={false}>
      <div className="flex items-center justify-between border-b border-stroke px-4 py-3.5">
        <h2 className="text-[15px] font-medium">Health</h2>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-stroke-strong px-2.5 py-1 font-mono text-[11px] tracking-[0.06em] uppercase text-ink-2">
          <StatusDot tone={ok && !short ? "muted" : "warn"} className={ok && !short ? "bg-ink" : undefined} />
          {ok && !short ? "All good" : "Check"}
        </span>
      </div>
      <dl className="grid gap-2.5 px-4 py-3.5 text-[13px]">
        <Row label="zecd (passes)" ok={health.zecd.ok}>
          {health.zecd.height === null ? "no height" : `height ${health.zecd.height.toLocaleString("ru-KZ")} · lag ${health.zecd.lag ?? "?"}`}
        </Row>
        {health.escrow && (
          <Row label="Kepil escrow" ok={health.escrow.ok && !short}>
            {formatZec(health.escrow.spendableZec)} held / {formatZec(health.escrow.openDealsZec)} open
          </Row>
        )}
        <Row label="Overpay credit" ok={health.overpay.ok}>
          {health.overpay.creditCents === null ? "unknown" : `$${(health.overpay.creditCents / 100).toFixed(2)}`}
        </Row>
        <Row label="Network" ok>
          {health.network}
        </Row>
      </dl>
    </GlassCard>
  );
}

function Row({ label, ok, children }: { label: string; ok: boolean; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="inline-flex items-center gap-2">
        {!ok && <StatusDot tone="warn" />}
        {label}
      </dt>
      <dd className="text-right font-mono text-ink-2 num">{children}</dd>
    </div>
  );
}
