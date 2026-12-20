"use client";

// The phone of the /creators setup tour: a 390×844 screen scaled to its column. Steps 1–4 draw the bot's Telegram chat
// natively (the bot's own texts, lib/i18n/content.ts creators.setup.chat), step 5 embeds the real Mini App creator screen.
// Both are cross-faded with the site's enter animation (which is off under prefers-reduced-motion).

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { useLang, useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { formatKzt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type Period, PRICE_PRESETS, SAMPLE_LINK, miniAppSrc } from "./logic";

const W = 390;
const H = 844;

type Msg = { from: "bot" | "me"; text: string; rows?: string[][]; muted?: boolean };

/** One inline button under a bot bubble, as Telegram draws it. */
function TgButton({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex h-10 flex-1 items-center justify-center truncate rounded-control border border-stroke bg-surface-1 px-3 text-[14px] text-ink-2 light:border-stroke-strong">
      {children}
    </span>
  );
}

/** Text with the sample join link underlined, as Telegram shows a link. */
function WithLink({ text }: { text: string }) {
  const parts = text.split(SAMPLE_LINK);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 && <span className="break-all underline underline-offset-2">{SAMPLE_LINK}</span>}
        </span>
      ))}
    </>
  );
}

function Bubble({ m }: { m: Msg }) {
  const me = m.from === "me";
  return (
    <div className={cn("grid max-w-[88%] gap-1.5", me ? "ml-auto" : "mr-auto", m.muted && "opacity-60")}>
      <div
        className={cn(
          "rounded-[18px] border px-3.5 py-2.5 text-[15px] leading-[1.4] whitespace-pre-wrap",
          me ? "rounded-br-sm border-stroke-strong bg-glass text-ink" : "rounded-bl-sm border-stroke bg-surface-2 text-ink light:border-stroke-strong light:bg-surface-1",
        )}
      >
        <WithLink text={m.text} />
      </div>
      {m.rows?.map((row, i) => (
        <div key={i} className="flex gap-1.5">
          {row.map((b) => (
            <TgButton key={b}>{b}</TgButton>
          ))}
        </div>
      ))}
    </div>
  );
}

function Chat({ step, price, period }: { step: number; price: number; period: Period }) {
  const t = useT(content);
  const { lang } = useLang();
  const title = t("creators.setup.chat.channel");
  const priceText = formatKzt(price, { lang });
  const periodText = t(period === "lifetime" ? "creators.setup.chat.periodLifetime" : "creators.setup.chat.periodMonthly");
  const join = t("creators.setup.chat.join", { title, price: priceText, period: periodText });

  const msgs: Msg[] = [
    { from: "me", text: t("creators.setup.chat.start") },
    { from: "bot", text: t("creators.setup.chat.intro"), rows: [[t("creators.setup.chat.addBot")]], muted: step >= 1 },
  ];
  if (step >= 1) {
    msgs.push({
      from: "bot",
      text: t("creators.setup.chat.askPrice", { title }),
      rows: step === 1 ? [PRICE_PRESETS.map((p) => formatKzt(p, { lang })), [t("creators.setup.chat.other")]] : undefined,
    });
  }
  if (step >= 2) {
    msgs.push({ from: "me", text: priceText });
    msgs.push({
      from: "bot",
      text: t("creators.setup.chat.askPeriod", { price: priceText }),
      rows: step === 2 ? [[t("creators.setup.chat.monthly"), t("creators.setup.chat.forever")]] : undefined,
    });
    msgs.push({ from: "me", text: t(period === "lifetime" ? "creators.setup.chat.forever" : "creators.setup.chat.monthly") });
  }
  if (step >= 3) {
    msgs.push({ from: "bot", text: t("creators.setup.chat.card", { title, price: priceText, period: periodText, link: SAMPLE_LINK }) });
    msgs.push({
      from: "bot",
      text: t("creators.setup.chat.preview", { text: join }),
      rows: [[t("creators.setup.chat.pay"), t("creators.setup.chat.payChat")]],
    });
  }

  return (
    <div className="flex h-full flex-col bg-surface-1">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-stroke px-4">
        <span aria-hidden className="grid size-9 place-items-center rounded-full border border-stroke-strong bg-glass text-[15px] font-semibold">
          Q
        </span>
        <div className="grid leading-tight">
          <span className="text-[15px] font-semibold">{t("creators.setup.chat.bot")}</span>
          <span className="text-[12px] text-ink-3">bot</span>
        </div>
        <span className="ml-auto rounded-chip border border-stroke px-2 py-0.5 text-[11px] text-ink-3">{t("creators.setup.chat.sample")}</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-hidden px-4 pt-6 pb-4 [mask-image:linear-gradient(to_bottom,transparent,black_56px)]">
        {msgs.map((m, i) => (
          <Bubble key={i} m={m} />
        ))}
      </div>
      <div className="flex h-14 shrink-0 items-center border-t border-stroke px-4 text-[14px] text-ink-3">Message</div>
    </div>
  );
}

/**
 * The whole phone. `notice` is a counter: each increase plays the "new member" notification once (step 5 only).
 */
export function SetupPhone({ step, price, period, theme, notice, ariaLabel }: { step: number; price: number; period: Period; theme: "light" | "dark"; notice: number; ariaLabel: string }) {
  const t = useT(content);
  const { lang } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.77);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1, e.contentRect.width / W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Each new `notice` shows the notification for a few seconds; `gone` remembers which one has been hidden.
  const [gone, setGone] = useState(0);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setGone(notice), 4200);
    return () => clearTimeout(id);
  }, [notice]);
  const shown = notice > 0 && gone !== notice ? notice : 0;

  return (
    <div role="group" aria-label={ariaLabel} className="mx-auto w-full max-w-[300px] rounded-[40px] border border-stroke-strong bg-surface-2 p-2 shadow-(--glass-shadow) lg:max-w-[min(340px,calc((100svh-9rem)*0.462))]">
      <div ref={box} className="relative overflow-hidden rounded-[32px] bg-surface-1" style={{ height: H * scale }}>
        <div className="absolute top-0 left-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${scale})` }}>
          <div key={step} className="size-full animate-enter">
          {step === 4 ? (
            <iframe
              src={miniAppSrc(price, period, theme, notice > 0)}
              title={t("creators.setup.chat.miniAria")}
              loading="lazy"
              tabIndex={-1}
              width={W}
              height={H}
              className="size-full border-0"
              style={{ width: W, height: H }}
            />
          ) : (
            <div aria-hidden className="size-full">
              <Chat step={step} price={price} period={period} />
            </div>
          )}
          </div>
        </div>
        {step === 4 && shown > 0 && (
          <div key={shown} role="status" className="pointer-events-none absolute inset-x-2 top-2 z-10 animate-enter">
            <div className="flex items-center gap-2.5 rounded-control border border-stroke-strong bg-surface-2 px-3 py-2.5 text-small text-ink shadow-(--glass-shadow)">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-ink-inverse">
                <Check className="size-3.5" aria-hidden />
              </span>
              <span className="min-w-0">
                {t("creators.setup.paid.notify", { price: formatKzt(price, { lang }) })}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
