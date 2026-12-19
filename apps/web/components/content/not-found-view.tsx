"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Coin } from "@/components/coin/coin";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { LinkCards } from "./blocks";
import { BOT_URL } from "./links";

/** The branded 404 (research R25): what happened, the likely cause, three ways on, and the bot for lost pass links. */
export function NotFoundView() {
  const t = useT(content);
  return (
    <div className="mx-auto grid w-full max-w-landing justify-items-center gap-10 px-4 pt-8 pb-16 sm:px-6 sm:pt-16 sm:pb-24">
      <div className="grid max-w-pay justify-items-center gap-5 text-center animate-enter">
        <Coin state="waiting" size={120} float className="size-[120px]" />
        <p className="text-label">404</p>
        <h1 className="text-display-2">{t("notFound.title")}</h1>
        <p className="text-lead">{t("notFound.body")}</p>
      </div>
      <LinkCards keys={["how", "privacy", "creators"]} className="w-full max-w-[56rem]" />
      <div className="grid max-w-pay justify-items-center gap-4 text-center">
        <p className="text-body text-ink-2">{t("notFound.lost")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild variant="secondary">
            <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
              {t("shared.openBot")} <ArrowUpRight aria-hidden />
            </a>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/">{t("shared.home")}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
