// The root 404 (flow spec §7.3): any unknown URL, and a pass, deal or plan link of the wrong shape, which proxy.ts
// rewrites here so it answers a real 404 before any loading skeleton streams. For those the proxy names the link in
// the DEAD_HEADER request header (lib/dead-link.ts), and this page shows that link's own 404 in the pay shell, as the
// route's not-found.tsx does for a well-shaped unknown token, with its title in the reader's language and no
// referrer (the URL held a token). Request-time: it renders inside the root layout's <Suspense>, which already reads
// the request for the language.

import type { Metadata } from "next";
import { headers } from "next/headers";
import { NotFoundView } from "@/components/content/not-found-view";
import { PublicShell } from "@/components/shell/public-shell";
import { DEAD_HEADER, isDeadKind, type DeadKind } from "@/lib/dead-link";
import { defineDict, makeT } from "@/lib/i18n/core";
import { notFoundCopy } from "@/lib/i18n/flow/not-found";
import { getRequestLang } from "@/lib/i18n/server";

const page = defineDict({
  en: {
    title: "Page not found",
    description: "This link doesn't lead anywhere. Pass and deal links are long, so check you copied all of it.",
  },
  ru: {
    title: "Страница не найдена",
    description: "Эта ссылка никуда не ведёт. Ссылки на пропуск и сделку длинные: проверьте, что скопировали её целиком.",
  },
  kk: {
    title: "Бет табылмады",
    description: "Бұл сілтеме ешқайда апармайды. Рұқсатнама мен мәміле сілтемелері ұзын, сондықтан толық көшіргеніңізді тексеріңіз.",
  },
});

async function deadKind(): Promise<DeadKind | null> {
  const v = (await headers()).get(DEAD_HEADER);
  return isDeadKind(v) ? v : null;
}

export async function generateMetadata(): Promise<Metadata> {
  const [kind, lang] = await Promise.all([deadKind(), getRequestLang()]);
  if (kind) {
    const t = makeT(notFoundCopy, lang);
    // The same title as the route's own 404 (its `missing`), and the token stays out of referrers (F-PASS-4).
    return { title: t(`kinds.${kind}.title`), robots: { index: false, follow: false }, referrer: "no-referrer" };
  }
  const t = makeT(page, lang);
  return { title: t("title"), description: t("description") };
}

export default async function NotFound() {
  const kind = await deadKind();
  if (kind) {
    return (
      <PublicShell>
        <NotFoundView kind={kind} />
      </PublicShell>
    );
  }
  return (
    <PublicShell width="wide">
      <NotFoundView />
    </PublicShell>
  );
}
