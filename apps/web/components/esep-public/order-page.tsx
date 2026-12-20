"use client";

// /esep/r/<token>: pay for one Esep report, watch it being written, read and print it (gap G9b).
// The page polls while the order can still change; the server matches the payment by its address, never the memo.
import { useCallback, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { RotateCcw, Wallet } from "lucide-react";
import { makeT, useLang, useT, type TFunction } from "@/lib/i18n";
import { esepPublic } from "@/lib/i18n/esep-public";
import { usePoll } from "@/lib/use-poll";
import { formatZec } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PublicShell } from "@/components/shell/public-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { QrCode } from "@/components/primitives/qr-code";
import { CopyField } from "@/components/primitives/copy-field";
import { Pill } from "@/components/primitives/logo";
import { Stepper, StatusDot } from "@/components/primitives/stepper";
import { ErrorCard, PageSkeleton } from "@/components/primitives/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { esepApi, type ReportOrderDTO, type ReportStatus } from "./api";
import { esepDateTime } from "./dates";
import { form } from "./plural";
import { PayloadPanel, ReportView } from "./report-view";

type EsepT = TFunction<(typeof esepPublic)["en"]>;

/** Statuses that can still change by themselves: the page polls every 3 s while one shows. */
const LIVE: ReadonlySet<ReportStatus> = new Set(["awaiting", "seen", "partial", "paid", "running"]);
const PAYING: ReadonlySet<ReportStatus> = new Set(["awaiting", "seen", "partial"]);
/** "New report" opens an empty upload page (upload-page.tsx reads the flag and drops it); Back keeps the list instead. */
const NEW_REPORT = "/esep?new=1";

/**
 * `missing`: the route already asked the API server-side and got its 404 (app/(public)/esep/r/[token]/page.tsx), so
 * the browser never requests the token (no 404 in the console) and the dead-end card shows at once.
 */
export function OrderPage({ token, missing = false }: { token: string; missing?: boolean }) {
  return missing ? <NotFoundCard /> : <LiveOrder token={token} />;
}

/** The loading state, in the report page's own shell and width, so the header doesn't jump when the order arrives. */
export function OrderSkeleton() {
  return (
    <PublicShell width="read">
      <PageSkeleton variant="read" className="pt-0" />
    </PublicShell>
  );
}

function NotFoundCard() {
  const t = useT(esepPublic);
  return <DeadEnd title={t("order.notFound.title")} body={t("order.notFound.body")} />;
}

/** A link that leads nowhere (or a server that doesn't answer) still has the site around it and a way on. */
function DeadEnd({ title, body, retry }: { title: string; body: string; retry?: () => void }) {
  const t = useT(esepPublic);
  return (
    <PublicShell width="read">
      <ErrorCard
        className="pt-6"
        title={title}
        body={body}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {retry && <Button variant="outline" onClick={retry}><RotateCcw aria-hidden /> {t("order.loadFailed.retry")}</Button>}
            <Button asChild variant={retry ? "ghost" : "primary"}><Link href={NEW_REPORT}>{t("order.newReport")}</Link></Button>
            <Button asChild variant="ghost"><Link href="/">{t("order.home")}</Link></Button>
          </div>
        }
      />
    </PublicShell>
  );
}

function LiveOrder({ token }: { token: string }) {
  const t = useT(esepPublic);
  const { lang } = useLang();
  const load = useCallback(() => esepApi.getOrder(token), [token]);
  const { data: o, error, loading, refresh } = usePoll(load, (d) => LIVE.has(d.status));

  if (loading && !o) return <OrderSkeleton />;
  if (!o) {
    // The server's own message is English ("Something went wrong"): the body is the page's words.
    return error?.code === "not_found" ? <NotFoundCard /> : (
      <DeadEnd title={t("order.loadFailed.title")} body={t("order.loadFailed.body")} retry={() => void refresh()} />
    );
  }

  const unit = o.testnet ? "TAZ" : "ZEC";
  const step = PAYING.has(o.status) ? 0 : o.status === "paid" ? 1 : o.status === "running" ? 2 : 3;
  /** The report's language when a finished report shows in a language other than the site's: what prints. */
  const printLang = o.status === "done" && o.report && o.lang !== lang ? o.lang : null;
  const printT = printLang ? makeT(esepPublic, printLang) : null;
  return (
    <PublicShell flags={o} width="read" right={<Pill>{t(o.testnet ? "order.network.testnet" : "order.network.mainnet")}</Pill>}>
      {/* grid-cols-1 is minmax(0, 1fr): without it the track grows to the payload's longest JSON line (wider than a phone). */}
      <div className="grid grid-cols-1 gap-4">
        {/* A finished report prints in its own language (ReportView), so the printed title block does too: the
            site-language one is for the screen, a report-language copy for paper. */}
        <OrderTitle order={o} t={t} unit={unit} className={printT ? "print:hidden" : undefined} />
        {printT && <OrderTitle order={o} t={printT} unit={unit} className="hidden print:grid" />}

        {(o.status !== "failed" && o.status !== "expired") && (
          <Stepper className="no-print" steps={[t("order.steps.pay"), t("order.steps.confirm"), t("order.steps.write"), t("order.steps.ready")]} current={step} done={o.status === "done"} />
        )}

        {/* Once the payment is in the mempool the pay details would only invite a second payment (as the pass page's SeenCard). */}
        {o.pay && o.status !== "seen" && <PayPanel order={o} unit={unit} />}
        {PAYING.has(o.status) && <PaymentStatus order={o} unit={unit} />}
        {PAYING.has(o.status) && <DemoControls token={token} order={o} refresh={refresh} />}

        {(o.status === "paid" || o.status === "running") && (
          <GlassCard className="grid gap-3 p-5" spotlight={false} aria-live="polite" aria-busy>
            <p className="font-medium">{t("order.writing.title")}</p>
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-16" />
            <p className="text-sm text-ink-2">
              {o.problem === "retrying" ? t("order.writing.retrying") : o.problem === "queued" ? t("order.writing.queued") : t("order.writing.body")}
            </p>
          </GlassCard>
        )}
        {/* Deleted: the rows are gone (not run within 24 h, REPORT_NOT_RUN), so no retry is possible, only the refund. */}
        {o.status === "failed" && (
          <Notice
            title={t("order.failed.title")}
            body={o.deleted ? t("order.failed.refund", { n: o.number }) : t("order.failed.body", { n: o.number, date: esepDateTime(o.deleteAt, lang) })}
          />
        )}
        {o.status === "expired" && (
          <Notice
            title={t("order.expired.title")}
            body={[t("order.expired.body", { hours: o.unpaidHours }), ...(o.payments.some((p) => p.confirmations > 0) ? [t("order.expired.paidSome", { n: o.number })] : [])].join(" ")}
          />
        )}
        {o.status === "done" && o.deleted && <Notice title={t("order.deleted.title")} body={t("order.deleted.body", { days: o.keepDays })} />}

        {o.status === "done" && o.report && <ReportView order={o} report={o.report} />}
        {!o.deleted && o.status !== "expired" && <PayloadPanel payload={o.payload} status={o.status} printLang={printLang} />}

        <div className="no-print grid gap-1 text-xs text-ink-3">
          <p>{t("upload.draft")}</p>
          {o.testnet && <p>{t("upload.testnet")}</p>}
        </div>
        <div className="no-print">
          <Button asChild variant="ghost" size="sm"><Link href={NEW_REPORT}>{t("order.newReport")}</Link></Button>
        </div>
      </div>
    </PublicShell>
  );
}

/** Eyebrow, "Esep report 18", the status pill and the period · regime · payments line, in the language of `t`. */
function OrderTitle({ order: o, t, unit, className }: { order: ReportOrderDTO; t: EsepT; unit: "TAZ" | "ZEC"; className?: string }) {
  return (
    <header className={cn("grid gap-1.5 print:text-black", className)}>
      <p className="eyebrow print:text-neutral-700">{t("upload.eyebrow")}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-serif text-[34px] leading-none">{t("order.title", { n: o.number })}</h1>
        <Pill className="print:border-neutral-400 print:text-neutral-700">{t(`order.status.${o.status}`)}</Pill>
      </div>
      <p className="text-sm text-ink-2 print:text-neutral-700">
        {t("order.period", { from: o.period.from, to: o.period.to })} · {t(`upload.regimes.${o.regime}`)}
        {o.rowsZec !== null && <> · {t(`order.rows.${form(t.lang, o.rows)}`, { n: o.rows, zec: formatZec(o.rowsZec, { unit }) })}</>}
      </p>
    </header>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <GlassCard className="grid gap-1.5 p-5" spotlight={false} role="status">
      <p className="font-medium">{title}</p>
      <p className="text-sm text-ink-2">{body}</p>
    </GlassCard>
  );
}

function PayPanel({ order, unit }: { order: ReportOrderDTO; unit: "TAZ" | "ZEC" }) {
  const t = useT(esepPublic);
  const pay = order.pay!;
  const amount = formatZec(pay.zec, { unit });
  return (
    <GlassCard className="no-print grid gap-3 p-4" spotlight={false}>
      <p className="font-medium">{t("order.pay.title", { zec: amount })}</p>
      <div className="grid grid-cols-[132px_1fr] items-center gap-3.5 max-[360px]:grid-cols-1 max-[360px]:justify-items-center">
        <QrCode value={pay.uri} label={t("order.pay.qrLabel", { zec: amount })} className="w-[132px] p-2" />
        <div className="grid gap-1.5">
          <span className="text-[13px] text-ink-2">{order.testnet ? t("order.pay.hintTestnet") : t("order.pay.hint")}</span>
          <span className="text-xs text-ink-3">{t("order.pay.qr")}</span>
        </div>
      </div>
      <CopyField label={t("order.pay.address")} value={pay.address} kind="address" />
      <CopyField label={t("order.pay.amount")} value={pay.zec} display={amount} kind="amount" />
      <CopyField label={t("order.pay.memo")} value={pay.memo} kind="text" />
      <Button asChild size="xl" className="w-full">
        <a href={pay.uri}><Wallet aria-hidden /> {t("order.pay.open")}</a>
      </Button>
    </GlassCard>
  );
}

function PaymentStatus({ order, unit }: { order: ReportOrderDTO; unit: "TAZ" | "ZEC" }) {
  const t = useT(esepPublic);
  const { lang } = useLang();
  const text = order.status === "seen" ? t("order.pay.seen")
    : order.status === "partial" ? t("order.pay.partial", { paid: formatZec(order.paid.zec, { unit }) })
      : t("order.pay.waiting");
  return (
    <GlassCard className="no-print grid gap-2 p-4" spotlight={false} aria-live="polite">
      <p className="flex items-center gap-2 text-[13.5px] text-ink-2">
        <StatusDot tone={order.status === "partial" ? "warn" : "live"} />
        {text}
      </p>
      <p className="text-xs text-ink-3">{t("order.pay.closes", { date: esepDateTime(order.deleteAt, lang) })}</p>
    </GlassCard>
  );
}

function DemoControls({ token, order, refresh }: { token: string; order: ReportOrderDTO; refresh: () => Promise<void> }) {
  const t = useT(esepPublic);
  const [busy, setBusy] = useState(false);
  // Once a payment is in the mempool, another simulated one would only overpay.
  if (!order.demo || order.status === "seen") return null;
  const run = async () => {
    setBusy(true);
    try {
      await esepApi.simulatePay(token);
      await refresh();
    } catch {
      toast.error(t("order.demo.failed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-stroke-strong p-3">
      <span className="w-full text-xs text-ink-3">{t("order.demo.note")}</span>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void run()}>{t("order.demo.button")}</Button>
    </div>
  );
}
