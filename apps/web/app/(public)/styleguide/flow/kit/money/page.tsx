"use client";

// /styleguide/flow/kit/money: AmountHero, AddressField, QrTile and RateHold (flow spec §1.2, §1.4, job F2).
// Sample data only: the addresses are made-up strings in the testnet format (their checksums are wrong, so
// no wallet accepts them) and no API is called. The clock is simulated, so the page renders the same on the
// server and in the browser.

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Play, RotateCcw } from "lucide-react";
import { NAV_BACK } from "@/components/flow/page-transition";
import { AddressField } from "@/components/primitives/address-field";
import { AmountHero } from "@/components/primitives/amount-hero";
import { useCoinUnit } from "@/components/primitives/network";
import { QrTile, QrTileLarge } from "@/components/primitives/qr-tile";
import { RateHold } from "@/components/primitives/rate-hold";
import { PreviewFrame } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/i18n";
import { payKit } from "@/lib/i18n/flow/pay-kit";
import { cn } from "@/lib/utils";

/** 110 characters: the length of the Orchard-only unified addresses the server makes for passes today. */
const ADDRESS =
  "utest10fkr4nlej277252l3pyksm7ddduxfp5cxt46pzhv8dpavrd5jtvvaw02z72wjxasjheek70w2j4evlvqtl4y0mk7p2qm6rvwx904uacm";
/** 141 characters: a longer unified address, to show the wrap. */
const ADDRESS_LONG =
  "utest104ss3yh2fzsdtyjnj4w35lajh0u83ew850evlk8s8567sef24mq8htk5qy72lnwx99pdplv26xqz7da0kdz6zf7k63tclgamzptpx40hyatudllv9xlhgq2thnj3hzzvdj4vkmk";
const ZEC = "0.00641309";
const URI = `zcash:${ADDRESS}?amount=${ZEC}&memo=UGFzcyAxMDQy`;
/** The simulated clock starts here (20 Dec 2026, 20:00 Astana) and ticks once a second after hydration. */
const BASE = Date.UTC(2026, 11, 20, 15, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const noop = () => {};

function Block({ title, code, note, children }: { title: string; code?: string; note: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-5 border-t border-stroke pt-8">
      <header className="grid gap-1.5">
        {code && <code className="font-mono text-label">{code}</code>}
        <h2 className="text-h2">{title}</h2>
        <p className="text-small prose-width">{note}</p>
      </header>
      {children}
    </section>
  );
}

function Sub({ children }: { children: React.ReactNode }) {
  return <p className="text-label">{children}</p>;
}

/** A pay card as the pass page draws it: solid surface, radius 28, padding 24 / 32. */
function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("surface grid gap-6 rounded-hero p-6 sm:p-8", className)}>{children}</div>;
}

export default function MoneyKitPage() {
  return (
    <PublicShell width="pay">
      <Suspense fallback={null}>
        <Frame />
      </Suspense>
    </PublicShell>
  );
}

/** The preview frame: ?rm=1 (reduced motion everywhere, CSS too), noindex and the preview label. */
function Frame() {
  const query = useSearchParams();
  return (
    <PreviewFrame area="kit" fixture="money" query={query}>
      <MoneyKit />
    </PreviewFrame>
  );
}

function MoneyKit() {
  const t = useT(payKit);
  const unit = useCoinUnit();

  const [clock, setClock] = useState(BASE);
  useEffect(() => {
    const id = setInterval(() => setClock((c) => c + 1000), 1000);
    return () => clearInterval(id);
  }, []);

  const [sheenRun, setSheenRun] = useState(0);
  const [taps, setTaps] = useState(0);
  const [bigOpen, setBigOpen] = useState(false);

  // RateHold on the real clock: a 6-second quote, onExpire counted, a new quote 1.2 s later.
  const [runExp, setRunExp] = useState<string | null>(null);
  const [requests, setRequests] = useState(0);
  const requote = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (requote.current) clearTimeout(requote.current);
    },
    [],
  );
  function startRun() {
    if (requote.current) clearTimeout(requote.current);
    setRunExp(iso(Date.now() + 6000));
  }
  function onRunExpire() {
    setRequests((n) => n + 1);
    requote.current = setTimeout(() => setRunExp(iso(Date.now() + 30 * 60_000)), 1200);
  }

  const qrLabel = t("kit.qr.label", { unit });
  const openQr = () => {
    setTaps((n) => n + 1);
    setBigOpen(true);
  };
  const held = (
    <>
      {t("kit.send.period")}
      {" · "}
      <RateHold expiresAt={iso(BASE + (29 * 60 + 41) * 1000)} now={clock} onExpire={noop} />
    </>
  );

  return (
    <div className="grid gap-12 pb-10 sm:pt-6">
      <header className="grid gap-3">
        <p className="text-label">{t("kit.label")}</p>
        <h1 className="text-h1 text-balance">{t("kit.title")}</h1>
        <p className="text-lead text-ink-2">{t("kit.lead")}</p>
        <p>
          <Link
            href="/styleguide/flow"
            transitionTypes={NAV_BACK}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {t("kit.back")}
          </Link>
        </p>
      </header>

      <Block title={t("kit.send.title")} code="AmountHero" note={t("kit.send.note")}>
        <AmountHero label={t("kit.send.label")} zec={ZEC} exact kzt="2000" footer={held} />
        <div className="grid gap-3">
          <Sub>{t("kit.send.longTitle")}</Sub>
          <div className="w-72 rounded-control border border-dashed border-stroke-strong p-3 sm:w-96">
            <AmountHero label={t("kit.send.label")} zec="1234.56789012" exact kzt="3850000" footer={t("kit.send.period")} />
          </div>
        </div>
        <div className="grid gap-3">
          <Sub>{t("kit.send.busyTitle")}</Sub>
          <AmountHero label={t("kit.send.label")} zec="0.01923927" exact busy kzt="6000" footer={t("kit.send.period")} />
        </div>
      </Block>

      <Block title={t("kit.confirmed.title")} code="AmountHero" note={t("kit.confirmed.note")}>
        <AmountHero key={sheenRun} label={t("kit.confirmed.label")} zec={ZEC} confirmed sheen kzt="2000" kztApprox />
        <div>
          <Button type="button" variant="secondary" onClick={() => setSheenRun((n) => n + 1)}>
            <RotateCcw aria-hidden />
            {t("kit.confirmed.replay")}
          </Button>
        </div>
      </Block>

      <Block title={t("kit.address.title")} code="AddressField" note={t("kit.address.note")}>
        <div className="grid gap-3">
          <Sub>{t("kit.address.liveTitle")}</Sub>
          <AddressField label={t("kit.address.label")} value={ADDRESS} note={t("kit.address.hint")} />
        </div>
        <div className="grid gap-3">
          <Sub>{t("kit.address.longTitle")}</Sub>
          <AddressField label={t("kit.address.label")} value={ADDRESS_LONG} />
        </div>
        <div className="grid gap-3">
          <Sub>{t("kit.address.inCard")}</Sub>
          <Card>
            <AmountHero label={t("kit.send.label")} zec={ZEC} exact kzt="2000" footer={held} />
            <AddressField label={t("kit.address.label")} value={ADDRESS} note={t("kit.address.hint")} />
          </Card>
        </div>
      </Block>

      <Block title={t("kit.qr.title")} code="QrTile · QrTileLarge" note={t("kit.qr.note")}>
        <div className="flex flex-wrap items-start gap-8">
          <div className="grid gap-2">
            <QrTile uri={URI} label={qrLabel} size={216} onOpen={openQr} />
            <p className="text-label text-center tabular-nums" aria-live="polite">
              {t("kit.qr.taps", { n: taps })}
            </p>
          </div>
          <QrTile uri={URI} label={qrLabel} size={180} />
        </div>
        <Dialog open={bigOpen} onOpenChange={setBigOpen}>
          <DialogContent className="sm:max-w-[480px]">
            <DialogTitle>{t("kit.qr.bigTitle")}</DialogTitle>
            <QrTileLarge uri={URI} label={qrLabel} />
          </DialogContent>
        </Dialog>
      </Block>

      <Block title={t("kit.rate.title")} code="RateHold" note={t("kit.rate.note")}>
        <div className="surface grid divide-y divide-stroke rounded-card px-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4">
            <p className="text-small">{t("kit.rate.fresh")}</p>
            <p className="text-small">
              <RateHold expiresAt={iso(BASE + (29 * 60 + 41) * 1000)} now={clock} onExpire={noop} />
            </p>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4">
            <p className="text-small">{t("kit.rate.low")}</p>
            <p className="text-small">
              <RateHold expiresAt={iso(BASE + (4 * 60 + 12) * 1000)} now={clock} onExpire={noop} />
            </p>
          </div>
          <div className="grid gap-3 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <p className="text-small">{t("kit.rate.run")}</p>
              <p className="text-small" data-testid="rate-run">
                {runExp ? <RateHold expiresAt={runExp} onExpire={onRunExpire} /> : <span className="text-ink-3">{t("kit.rate.idle")}</span>}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button type="button" variant="secondary" size="sm" onClick={startRun}>
                <Play aria-hidden />
                {runExp ? t("kit.rate.runAgain") : t("kit.rate.runButton")}
              </Button>
              <span className="text-label tabular-nums" data-testid="rate-requests" aria-live="polite">
                {t("kit.rate.requests", { n: requests })}
              </span>
            </div>
          </div>
        </div>
      </Block>

      <Block title={t("kit.themes.title")} note={t("kit.themes.note")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {(["dark", "light"] as const).map((theme) => (
            <div key={theme} className={cn(theme, "grid gap-5 rounded-card border border-stroke bg-(--bg) p-4 text-ink")}>
              <p className="text-label">{t(`kit.themes.${theme}`)}</p>
              <AmountHero label={t("kit.send.label")} zec={ZEC} exact kzt="2000" footer={t("kit.send.period")} />
              <QrTile uri={URI} label={qrLabel} size={180} onOpen={openQr} />
              <AddressField label={t("kit.address.label")} value={ADDRESS} />
            </div>
          ))}
        </div>
      </Block>
    </div>
  );
}
