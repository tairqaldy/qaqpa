"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, CircleDashed, CircleX, RefreshCw } from "lucide-react";
import { LiveDot, StatusChip, type ChipTone } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { PublicHealthDTO } from "@/lib/dto";
import { plural, useLang, useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { cn } from "@/lib/utils";
import { ContentHeader, ContentPage, KeepReading, MoreLink } from "./blocks";

/** The public GET /api/health is cached 15 s on the server (docs/security.md), so asking more often is useless. */
const EVERY_MS = 15_000;

type Value = { text: string; tone: ChipTone; icon: React.ReactNode };
type Pace = { n: number; s: number | null };

/** Block pace measured in this tab: from the first height change we saw to the latest one. */
interface PaceTrack {
  h0: number;
  t0: number;
  first?: { h: number; t: number };
  last?: { h: number; t: number };
}

function pace(track: PaceTrack): Pace {
  const { h0, t0, first, last } = track;
  if (!last) return { n: 0, s: null };
  const n = last.h - h0;
  // Only two changes we saw arrive give an honest interval; before that we know the count, not the pace.
  if (!first || last.h <= first.h || last.t <= t0) return { n, s: null };
  return { n, s: Math.max(1, Math.round((last.t - first.t) / 1000 / (last.h - first.h))) };
}

/** /status: live public health of this server, refreshed every 15 s, with what each flag means. */
export function StatusBoard() {
  const t = useT(content);
  const { lang, locale } = useLang();
  const blockWord = (n: number) =>
    plural(lang, n, {
      one: t("status.pace.blocks.one"),
      few: t("status.pace.blocks.few"),
      many: t("status.pace.blocks.many"),
      other: t("status.pace.blocks.other"),
    });
  const [health, setHealth] = useState<PublicHealthDTO | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [blocks, setBlocks] = useState<Pace>({ n: 0, s: null });
  const nextAt = useRef(0);
  const inflight = useRef(false);
  const track = useRef<PaceTrack | null>(null);

  const check = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    try {
      const h = await api.getHealth();
      const at = Date.now();
      // A simulated chain (MemZecd under pnpm demo:all) gains a block on every demo poll, so its pace says nothing
      // about Zcash: it is not tracked.
      const height = h.zecd?.simulated ? undefined : h.zecd?.height;
      if (typeof height === "number") {
        const tr = track.current;
        if (!tr) track.current = { h0: height, t0: at };
        else if (height > (tr.last?.h ?? tr.h0)) {
          tr.first ??= { h: height, t: at };
          tr.last = { h: height, t: at };
          setBlocks(pace(tr));
        }
      }
      setHealth(h);
      setFailed(false);
      setCheckedAt(at);
    } catch {
      setFailed(true);
      setCheckedAt(Date.now());
    } finally {
      inflight.current = false;
      nextAt.current = Date.now() + EVERY_MS;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void check();
    const id = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (!document.hidden && n >= nextAt.current) void check();
    }, 1000);
    return () => clearInterval(id);
  }, [check]);

  const ok = (b: boolean | undefined): Value =>
    b
      ? {
          text: t("status.value.ok"),
          tone: "neutral",
          icon: <CircleCheck aria-hidden />,
        }
      : {
          text: t("status.value.fail"),
          tone: "problem",
          icon: <CircleX aria-hidden />,
        };
  const off: Value = {
    text: t("status.value.off"),
    tone: "neutral",
    icon: <CircleDashed aria-hidden />,
  };
  const plain = (text: string): Value => ({
    text,
    tone: "neutral",
    icon: null,
  });

  const h = failed ? null : health;
  const unknown: Value = { text: t("status.value.unknown"), tone: "neutral", icon: <CircleDashed aria-hidden /> };
  const simulated: Value = { text: t("status.value.simulated"), tone: "neutral", icon: <CircleDashed aria-hidden /> };
  // A part that is an in-memory stand-in (MemZecd, FakeOverpay) and answers says "Simulated", not "Working"; a
  // failing one still fails. Per part, not the demo flag: demo mode can run with a real zecd or a real Overpay.
  const real = (part: { ok: boolean; simulated?: boolean } | null | undefined): Value => (part?.ok && part.simulated ? simulated : ok(part?.ok));
  const chainSim = h?.zecd?.simulated === true;
  const height = h?.zecd?.height;
  const heightText = typeof height === "number" && !chainSim ? new Intl.NumberFormat(locale).format(height) : null;
  // null while the first check runs (skeleton); "Unknown" once the server can't be reached.
  const known = (v: (x: PublicHealthDTO) => Value): Value | null => (h ? v(h) : failed ? unknown : null);
  const rows: {
    key: "network" | "height" | "zecd" | "escrow" | "overpay" | "demo";
    value: Value | null;
    big?: string;
  }[] = [
    { key: "network", value: known((x) => plain(x.network === "mainnet" ? t("status.value.mainnet") : t("status.value.testnet"))) },
    { key: "height", value: chainSim ? simulated : heightText ? null : known(() => unknown), big: heightText ?? undefined },
    { key: "zecd", value: known((x) => real(x.zecd)) },
    { key: "escrow", value: known((x) => (x.escrow ? real(x.escrow) : off)) },
    { key: "overpay", value: known((x) => real(x.overpay)) },
    { key: "demo", value: known((x) => plain(x.demo ? t("status.value.on") : t("status.value.off"))) },
  ];

  const overall: "checking" | "ok" | "degraded" | "down" = failed
    ? "down"
    : !health
      ? "checking"
      : health.zecd?.ok && (health.escrow === null || health.escrow.ok) && health.overpay?.ok
        ? "ok"
        : "degraded";
  const time = checkedAt
    ? new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(checkedAt)
    : null;
  // `now` ticks once a second and can lag the latest check, so clamp to the 15 s interval.
  const left = checkedAt && now ? Math.min(EVERY_MS / 1000, Math.max(0, Math.ceil((checkedAt + EVERY_MS - now) / 1000))) : null;

  return (
    <ContentPage>
      <ContentHeader label={t("status.label")} title={t("status.title")} lead={t("status.lead")} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <div className="grid gap-4">
          <section className={cn("grid gap-3 p-5 sm:p-6", overall === "down" ? "rounded-card border border-danger/55" : "glass-strong")}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Only the overall line is live: the countdown below changes every second and would flood a screen reader. */}
              <p aria-live="polite" className={cn("flex items-center gap-2.5 text-h2", overall === "down" && "text-danger")}>
                {overall === "ok" && <LiveDot className="size-2.5" />}
                {overall === "degraded" && <CircleAlert className="size-5 shrink-0" aria-hidden />}
                {overall === "down" && <CircleX className="size-5 shrink-0" aria-hidden />}
                {overall === "checking" && <span aria-hidden className="size-2.5 rounded-full bg-ink-3" />}
                {t(`status.overall.${overall}`)}
              </p>
              <Button variant="ghost" size="sm" onClick={() => void check()} disabled={busy}>
                <RefreshCw className={cn(busy && "motion-safe:animate-spin")} aria-hidden />
                {t("status.refresh")}
              </Button>
            </div>
            {overall === "down" && <p className="text-body">{t("status.downBody")}</p>}
            {time && (
              <p className="text-small tabular-nums">
                {t("status.checked", { time })}
                {left !== null && !busy && <span aria-hidden> · {t("status.next", { s: left })}</span>}
              </p>
            )}
          </section>

          {/* Each row: the name, its value, then what it means (a second dd). */}
          <dl className="surface grid">
            {rows.map(({ key, value, big }) => (
              <div
                key={key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-stroke px-5 py-4 last:border-b-0 sm:px-6"
              >
                <dt className="text-body font-medium">{t(`status.rows.${key}.name`)}</dt>
                <dd className="flex min-h-6 items-center justify-self-end">
                  {big ? (
                    <span className="text-amount">{big}</span>
                  ) : value ? (
                    <StatusChip tone={value.tone} label={value.text} icon={value.icon} />
                  ) : (
                    <span aria-hidden className="h-6 w-20 animate-pulse rounded-full bg-glass-strong" />
                  )}
                </dd>
                <dd className="col-span-2 text-small prose-width">{t(`status.rows.${key}.help`)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <aside className="grid gap-4 lg:sticky lg:top-6">
          <section aria-labelledby="pace-title" className="surface grid gap-3 p-5 sm:p-6">
            <h2 id="pace-title" className="text-label">
              {t("status.pace.title")}
            </h2>
            <div className="grid gap-0.5">
              <p className="text-h1 tabular-nums">{blocks.s ? t("status.pace.value", { s: blocks.s }) : t("status.pace.none")}</p>
              <p className="text-small">{t("status.pace.per")}</p>
            </div>
            <p className="text-body text-ink-2 tabular-nums">
              {chainSim
                ? t("status.pace.simulated")
                : blocks.n === 0
                  ? t("status.pace.waiting")
                  : t("status.pace.seen", { n: blocks.n, blocks: blockWord(blocks.n) })}
            </p>
            {heightText && <p className="text-small tabular-nums">{t("status.pace.height", { h: heightText })}</p>}
          </section>
          <p className="text-small">{t("status.note")}</p>
          <MoreLink href="/how-it-works#timings">{t("how.timing.title")}</MoreLink>
        </aside>
      </div>

      <KeepReading keys={["how", "privacy", "terms"]} />
    </ContentPage>
  );
}
