import type { Metadata } from "next";
import { Landing } from "@/components/landing/landing";
import { hero } from "@/lib/i18n/landing/hero";
import { getRequestLang } from "@/lib/i18n/server";
import { makeT, type Lang } from "@/lib/i18n/core";

// The title and description follow the request's language (lib/i18n/server.ts: ?lang, the cookie, then
// Accept-Language), as the page itself does: "Qaqpa · " and the hero's title, and the hero lead, so the
// shielded-balance condition on the privacy claim travels with every link preview. The title is absolute (the root
// layout's template would add a second "· Qaqpa"). openGraph and twitter replace the layout's objects whole, so they
// repeat its type, site name and card. The root layout already reads the request, so this adds no dynamic work.
const OG_LOCALE: Record<Lang, string> = { en: "en_US", ru: "ru_RU", kk: "kk_KZ" };

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getRequestLang();
  const t = makeT(hero, lang);
  const title = `Qaqpa · ${t("title")}`;
  const description = t("lead");
  return {
    title: { absolute: title },
    description,
    openGraph: { type: "website", siteName: "Qaqpa", locale: OG_LOCALE[lang], title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function Home() {
  return <Landing />;
}
