"use client";

// /esep: Esep for hire. Anyone uploads the payments they received (date and ZEC amount), picks a month, a tax regime
// and a language, and goes on to pay one report. The file is read here; only "YYYY-MM-DD,amount" lines are sent.
import { useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, ShieldCheck } from "lucide-react";
import { useLang, useT } from "@/lib/i18n";
import { esepPublic } from "@/lib/i18n/esep-public";
import { ApiError } from "@/lib/api";
import { formatZec } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PublicShell } from "@/components/shell/public-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { useNetwork } from "@/components/primitives/network";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { esepApi, type ReportInfoDTO, type ReportLang, type ReportRegime } from "./api";
import { form } from "./plural";
import { almatyToday, MAX_FILE_BYTES, MAX_ROWS, monthRange, monthsOf, normalizedCsv, parsePayments, zatToZec } from "./csv";

const REGIMES: ReportRegime[] = ["self_employed", "simplified", "general"];
const LANGS: { id: ReportLang; label: string }[] = [{ id: "kk", label: "Қаз" }, { id: "ru", label: "Рус" }, { id: "en", label: "Eng" }];
const SHOW_ROWS = 8;
const SHOW_PROBLEMS = 6;
type MonthKey = "01" | "02" | "03" | "04" | "05" | "06" | "07" | "08" | "09" | "10" | "11" | "12";

function example(today: string): string {
  const ym = today.slice(0, 7), d = Number(today.slice(8, 10));
  const day = (n: number) => `${ym}-${String(Math.min(n, d)).padStart(2, "0")}`;
  return ["date,zec", `${day(1)},0.25`, `${day(5)},0.1`, `${day(9)},0.05`].join("\n");
}

/** Invisible copies of every option in their grid cell, from 640 up: the cell is as wide as the widest of them. */
function Widest({ texts, className }: { texts: string[]; className: string }) {
  return texts.map((text) => (
    <span key={text} aria-hidden className={cn("invisible col-start-1 row-start-1 hidden h-0 overflow-hidden whitespace-nowrap sm:block", className)}>
      {text}
    </span>
  ));
}

export function UploadPage() {
  const t = useT(esepPublic);
  const { lang } = useLang();
  const net = useNetwork();
  const router = useRouter();
  const fileId = useId();
  const pasteId = useId();

  const [info, setInfo] = useState<ReportInfoDTO | null>(null);
  const [text, setText] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [regime, setRegime] = useState<ReportRegime>("self_employed");
  /** The report language the reader picked; until then it follows the site language (also after a switch in the header). */
  const [pickedLang, setPickedLang] = useState<ReportLang | null>(null);
  const reportLang: ReportLang = pickedLang ?? lang;
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    esepApi.info().then((i) => { if (live) setInfo(i); }).catch(() => {});
    return () => { live = false; };
  }, []);

  // Back (or "New report") after an order. Next keeps this page mounted but hidden (React Activity) while the order
  // page shows, and hiding runs this cleanup: it ends the "Creating your order…" hold, so the page comes back usable
  // with the list still in it. The hold lasts until the order page has replaced this one, so no second order slips in.
  // A restore from the browser's back-forward cache runs no effects: pageshow does the same there.
  // "New report" on an order page links here with ?new=1: that one comes back empty, so the list just ordered isn't paid
  // for twice by mistake. The flag leaves the address at once, so a later Back to this page keeps its list.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("new")) {
      url.searchParams.delete("new");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a one-time read of the address on arrival
      setText(""); setMonth(null); setFileError(null);
    }
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) { setBusy(false); setSubmitError(null); }
    };
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pageshow", onShow);
      setBusy(false);
      setSubmitError(null);
    };
  }, []);

  const today = almatyToday();
  const parsed = useMemo(() => (text.trim() ? parsePayments(text, today) : null), [text, today]);
  const months = useMemo(() => (parsed ? monthsOf(parsed.rows) : []), [parsed]);
  const chosen = month && months.includes(month) ? month : months[0] ?? null;
  const rows = useMemo(() => (parsed && chosen ? parsed.rows.filter((r) => r.date.startsWith(chosen)) : []), [parsed, chosen]);
  const outside = (parsed?.rows.length ?? 0) - rows.length;
  const problems = parsed?.problems ?? [];
  const totalZat = rows.reduce((a, r) => a + r.zat, 0);

  const testnet = info?.testnet ?? net.testnet;
  const unit = testnet ? "TAZ" : "ZEC";
  const price = info ? formatZec(info.price.zec, { unit }) : "—";
  const canSubmit = !!parsed && problems.length === 0 && rows.length > 0 && !!chosen && !busy;

  const onFile = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    setFileError(null);
    if (!f) return;
    // A refused file also clears the list read before it, so nobody pays for the previous file by mistake.
    if (f.size > MAX_FILE_BYTES) { setText(""); setMonth(null); setFileError(t("upload.input.fileTooBig")); input.value = ""; return; }
    try { setText(await f.text()); } catch { setText(""); setFileError(t("upload.input.fileUnreadable")); }
    setMonth(null);
    input.value = ""; // so choosing the same file again (after Clear, or after editing) reads it again
  };

  /** "2026-12" → "December 2026" (the dictionary's month names: Chrome has no Kazakh ones in Intl). */
  const monthLabel = (ym: string) => `${t(`months.${ym.slice(5, 7) as MonthKey}`)} ${ym.slice(0, 4)}`;

  const submit = async () => {
    if (!canSubmit || !chosen) return;
    setBusy(true);
    setSubmitError(null);
    try {
      const { from, to } = monthRange(chosen, today);
      const r = await esepApi.createOrder({ csv: normalizedCsv(rows), regime, lang: reportLang, from, to });
      router.push(`/esep/r/${encodeURIComponent(r.token)}`);
    } catch (e) {
      // In the page's language by code; the server's own text (English, "Line 3: …") only on the English page.
      const code = e instanceof ApiError ? e.code : null;
      const known = code === "invalid" || code === "rate_limited" || code === "unavailable" || code === "too_large" ? code : null;
      const detail = lang === "en" && code === "invalid" && e instanceof ApiError ? ` (${e.message})` : "";
      setSubmitError(known ? `${t(`upload.errors.${known}`)}${detail}` : t("upload.failed"));
      setBusy(false);
    }
  };

  const problemText = (p: { line: number; problem: (typeof problems)[number]["problem"] }) =>
    `${p.line > 0 ? t("upload.problems.line", { line: p.line }) : t("upload.problems.file")}: ${t(`upload.problems.${p.problem}`, { rows: MAX_ROWS })}`;

  return (
    <PublicShell flags={{ testnet, demo: info?.demo }} width="read">
      <div className="grid gap-5">
        <header className="grid gap-2">
          <p className="eyebrow">{t("upload.eyebrow")}</p>
          <h1 className="font-serif text-[36px] leading-[1.02] sm:text-[44px]">{t("upload.title")}</h1>
          <p className="text-[15px] leading-relaxed text-ink-2">{t("upload.lead", { price })}</p>
          <ol className="mt-1 grid gap-1.5 text-sm sm:grid-cols-3">
            {(["one", "two", "three"] as const).map((k, i) => (
              <li key={k} className="flex gap-2 rounded-xl border border-stroke px-3 py-2.5">
                <span className="num font-mono text-ink-3">{i + 1}</span>
                <span>{t(`upload.steps.${k}`, { price })}</span>
              </li>
            ))}
          </ol>
        </header>

        <GlassCard as="section" spotlight={false} className="grid gap-4 p-4 sm:p-5" aria-labelledby="esep-input">
          <h2 id="esep-input" className="text-[15px] font-medium">{t("upload.input.title")}</h2>
          <div className="grid gap-1.5">
            <label htmlFor={fileId} className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-chip border border-(--glass-border) bg-glass-strong px-3 py-2 text-sm shadow-(--glass-rim) hover:border-stroke-strong focus-within:outline-2">
              <FileUp className="size-4" aria-hidden /> {t("upload.input.file")}
              <input id={fileId} type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" className="sr-only" onChange={(e) => void onFile(e.currentTarget)} />
            </label>
            <p className="text-xs text-ink-3">{t("upload.input.fileHint", { rows: MAX_ROWS })}</p>
            {fileError && <p className="text-xs text-danger" role="alert">{fileError}</p>}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={pasteId}>{t("upload.input.paste")}</Label>
            <textarea
              id={pasteId}
              value={text}
              onChange={(e) => { setText(e.target.value); setMonth(null); }}
              placeholder={t("upload.input.placeholder")}
              rows={7}
              spellCheck={false}
              autoComplete="off"
              className="min-h-36 w-full rounded-xl border border-stroke bg-glass px-3 py-2 font-mono text-[13px] leading-relaxed focus-visible:border-stroke-strong"
            />
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => { setText(example(today)); setMonth(null); }}>{t("upload.input.example")}</Button>
              {text && <Button variant="ghost" size="sm" onClick={() => { setText(""); setMonth(null); setFileError(null); }}>{t("upload.input.clear")}</Button>}
            </div>
          </div>
        </GlassCard>

        {parsed && problems.length > 0 && (
          <GlassCard as="section" spotlight={false} className="grid gap-2 border-danger/40 p-4" role="alert" aria-labelledby="esep-problems">
            <h2 id="esep-problems" className="text-[15px] font-medium">{t("upload.problems.title")}</h2>
            <ul className="grid gap-1 text-sm text-ink-2">
              {problems.slice(0, SHOW_PROBLEMS).map((p) => <li key={`${p.line}:${p.problem}`}>{problemText(p)}</li>)}
            </ul>
            {problems.length > SHOW_PROBLEMS && <p className="text-xs text-ink-3">{t("upload.problems.more", { n: problems.length - SHOW_PROBLEMS })}</p>}
          </GlassCard>
        )}

        {parsed && problems.length === 0 && rows.length > 0 && (
          <GlassCard as="section" spotlight={false} className="grid gap-3 p-4 sm:p-5" aria-labelledby="esep-preview">
            <h2 id="esep-preview" className="text-[15px] font-medium">{t("upload.preview.title")}</h2>
            <p className="text-sm">{t(`upload.preview.rows.${form(lang, rows.length)}`, { n: rows.length, zec: formatZec(zatToZec(totalZat), { unit }) })}</p>
            {parsed.columns && parsed.columns.total > 2 && (
              <p className="text-xs text-ink-3">
                {t(`upload.preview.columns.${form(lang, parsed.columns.total - 2)}`, { date: parsed.columns.date + 1, amount: parsed.columns.amount + 1, ignored: parsed.columns.total - 2 })}
              </p>
            )}
            <table className="w-full text-sm">
              <caption className="sr-only">{t("upload.preview.first")}</caption>
              <tbody>
                {rows.slice(0, SHOW_ROWS).map((r) => (
                  <tr key={r.line} className="border-t border-stroke first:border-t-0">
                    <td className="num py-1.5 font-mono text-ink-2">{r.date}</td>
                    <td className="num py-1.5 text-right font-mono">{formatZec(zatToZec(r.zat), { unit })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > SHOW_ROWS && <p className="text-xs text-ink-3">{t("upload.preview.more", { n: rows.length - SHOW_ROWS })}</p>}
            {outside > 0 && <p className="text-xs text-ink-2">{t("upload.preview.outside", { n: outside })}</p>}
          </GlassCard>
        )}

        <GlassCard as="section" spotlight={false} className="grid gap-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-start gap-4">
            {months.length > 1 && chosen && (
              <div className="grid gap-1.5">
                <Label htmlFor="esep-month">{t("upload.preview.month")}</Label>
                <Select value={chosen} onValueChange={setMonth}>
                  <SelectTrigger id="esep-month" className="w-44"><SelectValue /></SelectTrigger>
                  <SelectContent>{months.map((m) => <SelectItem key={m} value={m}>{monthLabel(m)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="grid w-full gap-1.5 sm:w-auto">
              <Label htmlFor="esep-regime">{t("upload.options.regime")}</Label>
              {/* Under 640 the trigger is full width and wraps: "Өзін-өзі жұмыспен қамтыған (4%)" on one line is wider than
                  a 320 screen. From 640 it stays on one line, and the column is as wide as the longest regime name or hint
                  in this language (Widest), so no name is cut and the row doesn't move when the choice changes. */}
              <div className="grid">
                <Select value={regime} onValueChange={(v) => setRegime(v as ReportRegime)}>
                  <SelectTrigger id="esep-regime" className="col-start-1 row-start-1 w-full py-2 text-left whitespace-normal data-[size=default]:h-auto data-[size=default]:min-h-11 sm:whitespace-nowrap sm:data-[size=default]:h-10 sm:data-[size=default]:min-h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {REGIMES.map((r) => <SelectItem key={r} value={r}>{t(`upload.regimes.${r}`)}</SelectItem>)}
                  </SelectContent>
                </Select>
                {/* The trigger's border, padding, gap and chevron around the name. */}
                <Widest texts={REGIMES.map((r) => t(`upload.regimes.${r}`))} className="border-x border-transparent pr-9 pl-3.5 text-body" />
              </div>
              <div className="grid">
                <p className="col-start-1 row-start-1 text-xs text-ink-3">{t(`upload.regimes.${regime}Hint`)}</p>
                <Widest texts={REGIMES.map((r) => t(`upload.regimes.${r}Hint`))} className="text-xs" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <span className="text-small leading-snug font-medium text-ink-2">{t("upload.options.lang")}</span>
              {/* A click on the language already on sends "": that is a choice too, so it stays on after a site switch. */}
              <ToggleGroup type="single" value={reportLang} onValueChange={(v) => setPickedLang((v || reportLang) as ReportLang)} variant="outline" aria-label={t("upload.options.lang")}>
                {LANGS.map((l) => <ToggleGroupItem key={l.id} value={l.id} className="px-3">{l.label}</ToggleGroupItem>)}
              </ToggleGroup>
            </div>
          </div>
          <div className="grid gap-2">
            <Button size="xl" className="w-full sm:w-fit" disabled={!canSubmit} onClick={() => void submit()}>
              {busy ? t("upload.submitting") : t("upload.submit")}
            </Button>
            <p className="text-xs text-ink-2">{t("upload.price", { price })} · {t("upload.draft")}</p>
            {testnet && <p className="text-xs text-ink-3">{t("upload.testnet")}</p>}
            {submitError && <p className="text-sm text-danger" role="alert">{submitError}</p>}
          </div>
        </GlassCard>

        <GlassCard as="section" spotlight={false} className="grid gap-2 p-4 sm:p-5" aria-labelledby="esep-privacy">
          <h2 id="esep-privacy" className="inline-flex items-center gap-2 text-[15px] font-medium"><ShieldCheck className="size-4" aria-hidden /> {t("upload.privacy.title")}</h2>
          <ul className="grid gap-1.5 text-sm text-ink-2">
            <li>{t("upload.privacy.sent")}</li>
            <li>{t("upload.privacy.ai")}</li>
            {/* Until /api/esep/info answers (and in the server-rendered HTML): core's REPORT_KEEP_SEC and REPORT_UNPAID_SEC. */}
            <li>{t("upload.privacy.deleted", { days: info?.keepDays ?? 7, hours: info?.unpaidHours ?? 2 })}</li>
            <li>{t("upload.privacy.link")}</li>
          </ul>
        </GlassCard>
      </div>
    </PublicShell>
  );
}
