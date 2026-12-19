// /styleguide/tg: every Telegram Mini App screen on sample data, light and dark (.loop/web/miniapp-spec.md §5.3).
// ?s=<screen> opens on that screen. The frames are /tg?mock=… pages; the page's language switch drives them.

import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicShell } from "@/components/shell/public-shell";
import { TgPreview } from "@/components/tg/preview/tg-preview";

export const metadata: Metadata = { title: "Mini App preview", robots: { index: false, follow: false } };

type SearchParams = Record<string, string | string[] | undefined>;

async function Preview({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const q = await searchParams;
  const s = Array.isArray(q.s) ? q.s[0] : q.s;
  return <TgPreview initial={s && /^[a-zA-Z0-9]{1,24}$/.test(s) ? s : null} />;
}

export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <PublicShell width="landing" nav>
      <div className="mx-auto w-full max-w-[1200px] px-5 py-10 sm:px-8 sm:py-14">
        <Suspense fallback={null}>
          <Preview searchParams={searchParams} />
        </Suspense>
      </div>
    </PublicShell>
  );
}
