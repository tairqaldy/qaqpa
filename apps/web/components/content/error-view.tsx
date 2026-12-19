"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Copy, RotateCcw } from "lucide-react";
import { Logo } from "@/components/primitives/logo";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { errors } from "@/lib/i18n/errors";

/** The digest Next attaches to server errors, so a report can be matched to the server log. */
export function errorDigest(error: unknown): string | null {
  if (error && typeof error === "object" && "digest" in error && typeof error.digest === "string") return error.digest;
  return null;
}

/**
 * The page-level error screen (research R26): brand mark, a title in the user's words, why their money is
 * not affected (no web route sends money; payouts run only from a server job), retry and home, and an error id.
 * Kept free of the page shell, so it still renders when the shell is what broke.
 */
export function ErrorView({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT(errors);
  const path = usePathname() ?? "";
  const digest = errorDigest(error);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    console.error(error);
  }, [error]);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(id);
  }, [copied]);

  const context = path.startsWith("/p/") ? t("pass") : path.startsWith("/d/") ? t("deal") : null;

  return (
    <main id="main" className="mx-auto grid min-h-dvh w-full max-w-pay content-center gap-8 px-4 py-16">
      <Logo />
      <div className="grid gap-4 animate-enter">
        <h1 className="text-h1">{t("title")}</h1>
        <p className="text-lead">{t("body")}</p>
        {context && <p className="text-body">{context}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={() => retry()}>
          <RotateCcw aria-hidden />
          {t("retry")}
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/">{t("home")}</Link>
        </Button>
      </div>
      {digest && (
        <div className="grid gap-2 border-t border-stroke pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-label">{t("errorId")}</span>
            <code className="text-mono break-all text-ink-2">{digest}</code>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={copied ? t("copied") : t("copy")}
              onClick={() => {
                void navigator.clipboard?.writeText(digest).then(() => setCopied(true), () => {});
              }}
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            </Button>
          </div>
          <p className="text-small">{t("report")}</p>
        </div>
      )}
    </main>
  );
}
