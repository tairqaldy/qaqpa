// generateMetadata for the content pages (/how-it-works, /privacy, /creators, /terms, /status) and /start. Server
// only. The tab title, the description and the link preview follow the request's language (lib/i18n/server.ts: ?lang,
// the cookie, then Accept-Language), as the page body, the landing and the 404 do. The title keeps the root layout's
// "%s · Qaqpa" template. openGraph and twitter replace the layout's objects whole, so they repeat its type, site name
// and card. The root layout already reads the request, so this adds no dynamic work (as on the landing).

import type { Metadata } from "next";
import { content } from "@/lib/i18n/content";
import { makeT, type Lang } from "@/lib/i18n/core";
import { getRequestLang } from "@/lib/i18n/server";

const OG_LOCALE: Record<Lang, string> = { en: "en_US", ru: "ru_RU", kk: "kk_KZ" };

export type ContentPage = "how" | "privacy" | "creators" | "terms" | "status" | "start";

export async function contentMetadata(page: ContentPage): Promise<Metadata> {
  const lang = await getRequestLang();
  const t = makeT(content, lang);
  const ogTitle = t(`meta.${page}.ogTitle`);
  const description = t(`meta.${page}.description`);
  return {
    title: t(`meta.${page}.title`),
    description,
    openGraph: { type: "website", siteName: "Qaqpa", locale: OG_LOCALE[lang], title: ogTitle, description },
    twitter: { card: "summary_large_image", title: ogTitle, description },
  };
}
