// /styleguide/flow: the index of every flow preview (flow spec §1.6, D9; job F6). One card per fixture and
// kit page of the spec, grouped by area, each with the state it shows and the query that makes it play.
// The catalog and the words live in lib/flow/preview.ts (EN/RU/KK, checked by preview.test.ts).
// ?rm=1 and ?now=… on this page are carried into every link. The dashboard and Esep previews come with
// part B of the build: until their routes exist in this checkout they are listed, marked "Part B", unlinked.

import type { Metadata } from "next";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { PublicShell } from "@/components/shell/public-shell";
import {
  PART_B_AREAS,
  PREVIEW_AREAS,
  PREVIEW_CATALOG,
  PREVIEW_SOURCE,
  fxKey,
  parsePreviewQuery,
  previewCopy,
  previewHref,
  type PreviewArea,
  type PreviewEntry,
} from "@/lib/flow/preview";
import type { Path, TFunction } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Flow previews", robots: { index: false, follow: false } };

type SearchParams = Record<string, string | string[] | undefined>;
type T = TFunction<(typeof previewCopy)["en"]>;
type Key = Path<(typeof previewCopy)["en"]>;

export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <PublicShell width="landing" nav>
      <Suspense fallback={null}>
        <FlowIndex searchParams={searchParams} />
      </Suspense>
    </PublicShell>
  );
}

/**
 * The part B areas whose preview route exists in this checkout (paths are static, so the server trace
 * stays these three files). Without the source tree (a build shipped on its own) every route counts as landed.
 */
function landedAreas(): Set<PreviewArea> {
  if (!existsSync(join(process.cwd(), "app/(public)/styleguide/flow/page.tsx"))) return new Set(PREVIEW_AREAS);
  const landed = new Set(PREVIEW_AREAS.filter((a) => !PART_B_AREAS.includes(a)));
  if (existsSync(join(process.cwd(), "app/(public)/styleguide/flow/dash/[fixture]/page.tsx"))) landed.add("dash");
  if (existsSync(join(process.cwd(), "app/(public)/styleguide/flow/esep/[fixture]/page.tsx"))) landed.add("esep");
  return landed;
}

/** The query words the options card explains, with a sample of each. Code, so never translated. */
const OPTIONS: { code: string; key: Key }[] = [
  { code: "?lang=ru · ?lang=kk", key: "index.options.lang" },
  { code: "?rm=1", key: "index.options.rm" },
  { code: "?now=2026-12-20T15:00:00Z", key: "index.options.now" },
  { code: "?prev=seen", key: "index.options.prev" },
  { code: "?stored=seen", key: "index.options.stored" },
];

async function FlowIndex({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = parsePreviewQuery(await searchParams);
  const t = await getT(previewCopy);
  const landed = landedAreas();
  const carry = { rm: query.rm, now: query.now === null ? null : new Date(query.now).toISOString() };
  const total = PREVIEW_AREAS.reduce((n, a) => n + PREVIEW_CATALOG[a].length, 0);

  // The toggle keeps ?now and flips ?rm.
  const toggle = new URLSearchParams();
  if (carry.now) toggle.set("now", carry.now);
  if (!query.rm) toggle.set("rm", "1");
  const toggleHref = toggle.toString() ? `/styleguide/flow?${toggle}` : "/styleguide/flow";

  return (
    <div className="mx-auto grid w-full max-w-landing min-w-0 grid-cols-1 gap-12 px-4 pt-12 pb-24 sm:px-6">
      <header className="grid max-w-[44rem] min-w-0 gap-3">
        <p className="text-label">{t("index.eyebrow")}</p>
        <h1 className="text-h1">{t("index.title")}</h1>
        <p className="prose-width text-lead">{t("index.lead")}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link
            href="/styleguide"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {t("index.back")}
          </Link>
          <span className="text-small tabular-nums">{t("index.total", { n: total, g: PREVIEW_AREAS.length })}</span>
        </p>
      </header>

      <section aria-labelledby="options-h" className="surface grid min-w-0 gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-12">
        <div className="grid min-w-0 gap-3">
          <h2 id="options-h" className="text-h3">
            {t("index.options.title")}
          </h2>
          <dl className="grid min-w-0 gap-x-6 gap-y-2 sm:grid-cols-[max-content_minmax(0,1fr)]">
            {OPTIONS.map(({ code, key }) => (
              <div key={code} className="grid min-w-0 gap-y-0.5 sm:col-span-2 sm:grid-cols-subgrid sm:items-baseline">
                <dt className="font-mono text-label break-all text-ink-2">{code}</dt>
                <dd className="text-small">{t(key)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Link
          href={toggleHref}
          replace
          scroll={false}
          prefetch={false}
          aria-label={`${t("index.options.toggle")}: ${query.rm ? t("index.options.on") : t("index.options.off")}`}
          className="flex min-h-11 w-full items-center gap-3 rounded-control border border-stroke px-3.5 py-2 text-ui font-medium text-ink sm:min-h-10 sm:w-auto sm:justify-self-start sm:py-0 transition-colors duration-(--dur-ui) ease-q hover:border-stroke-strong"
        >
          <span className="min-w-0 flex-1">{t("index.options.toggle")}</span>
          <span aria-hidden className={cn("relative h-5 w-8 shrink-0 rounded-full border transition-colors duration-(--dur-ui) ease-q", query.rm ? "border-ink bg-ink" : "border-stroke-strong")}>
            <span className={cn("absolute top-0.5 size-3.5 rounded-full transition-[left] duration-(--dur-ui) ease-q", query.rm ? "left-3.5 bg-ink-inverse" : "left-0.5 bg-ink-2")} />
          </span>
          <span className="min-w-[3.5em] text-small tabular-nums">{query.rm ? t("index.options.on") : t("index.options.off")}</span>
        </Link>
      </section>

      <nav aria-label={t("index.jump")} className="-mt-4">
        <ul className="flex flex-wrap gap-2">
          {PREVIEW_AREAS.map((area) => (
            <li key={area}>
              <a
                href={`#${area}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-stroke px-3.5 text-ui text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:border-stroke-strong hover:text-ink sm:min-h-9"
              >
                {t(`areas.${area}`)}
                <span className="text-ink-3 tabular-nums">{PREVIEW_CATALOG[area].length}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {PREVIEW_AREAS.map((area) => (
        <AreaSection key={area} area={area} t={t} live={landed.has(area)} carry={carry} />
      ))}
    </div>
  );
}

function AreaSection({ area, t, live, carry }: { area: PreviewArea; t: T; live: boolean; carry: { rm: boolean; now: string | null } }) {
  const entries = PREVIEW_CATALOG[area];
  const source = PREVIEW_SOURCE[area];
  const partB = !live && PART_B_AREAS.includes(area);
  return (
    <section id={area} aria-labelledby={`${area}-h`} className="grid min-w-0 scroll-mt-24 gap-5 border-t border-stroke pt-10">
      <header className="grid min-w-0 gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id={`${area}-h`} className="text-h2">
              {t(`areas.${area}`)}
            </h2>
            <span className="text-small tabular-nums">{t("index.count", { n: entries.length })}</span>
            {partB && (
              <span className="inline-flex h-6 items-center self-center rounded-full border border-stroke-strong px-2.5 text-label text-ink-2">
                {t("index.partB.tag")}
              </span>
            )}
          </div>
          <p className="font-mono text-label break-all">
            {source.route ? `${source.route} · ${source.section}` : source.section}
          </p>
        </div>
        {partB && <p className="prose-width text-small">{t("index.partB.note")}</p>}
      </header>
      <ul className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map((entry) => (
          <li key={entry.name} className="min-w-0">
            {partB ? <PendingCard entry={entry} text={t(fxKey(area, entry.name) as Key)} soon={t("index.partB.soon")} /> : (
              <PreviewCard href={previewHref(area, entry, carry)} entry={entry} text={t(fxKey(area, entry.name) as Key)} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The fixture name and its query, in mono: they are code (route segments and URL parameters). */
function CodeLine({ entry }: { entry: PreviewEntry }) {
  return (
    <span className="mt-auto flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono text-label">
      <span className="break-all text-ink-2">{entry.name}</span>
      {entry.query && <span className="break-all">?{entry.query}</span>}
    </span>
  );
}

function PreviewCard({ href, entry, text }: { href: string; entry: PreviewEntry; text: string }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="group surface flex h-full min-h-24 min-w-0 flex-col gap-3 p-4 transition-colors duration-(--dur-ui) ease-q hover:border-stroke-strong hover:bg-surface-2"
    >
      <span className="flex min-w-0 items-start justify-between gap-3">
        <span className="min-w-0 text-body font-medium text-ink">{text}</span>
        <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-ink-3 transition-colors duration-(--dur-ui) ease-q group-hover:text-ink" />
      </span>
      <CodeLine entry={entry} />
    </Link>
  );
}

/** A part B preview whose route hasn't landed: the same card, dashed and without a link. */
function PendingCard({ entry, text, soon }: { entry: PreviewEntry; text: string; soon: string }) {
  return (
    <div className="flex h-full min-h-24 min-w-0 flex-col gap-3 rounded-card border border-dashed border-stroke-strong p-4">
      <span className="flex min-w-0 items-start justify-between gap-3">
        <span className="min-w-0 text-body font-medium text-ink-2">{text}</span>
        <span className="shrink-0 text-label">{soon}</span>
      </span>
      <CodeLine entry={entry} />
    </div>
  );
}
