"use client";

// The page-level error screen (flow spec §7.4, research R26; job S1), used by app/error.tsx. A title in the
// user's words, why their link and money are not affected (no web route sends money; payouts run only from a
// server job, docs/security.md), "Try again", "Live status" and "Home", and the error ID Next attaches.
// The coin is the closed chrome still: no canvas on an error page. The error ID's copy button is 44 px on a
// phone (40 from sm, the contract's desktop size); "open an issue on GitHub" links the repo's issues.
//
//   <ErrorView error={error} retry={retry} />   app/error.tsx: logs the error, renders the public shell
//   <ErrorScreen digest="…" />                   the pure screen (the /styleguide/flow/states/error fixture)
//
// The shell is guarded: if PublicShell itself is what broke, the screen renders bare (its own <main> and the
// logo), so the error page still shows. app/global-error.tsx covers a broken root layout.

import { Component, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Copy, RotateCcw } from "lucide-react";
import { Coin } from "@/components/coin/coin";
import { NAV_BACK, NAV_FORWARD } from "@/components/flow/page-transition";
import { Logo } from "@/components/primitives/logo";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { notFoundCopy } from "@/lib/i18n/flow/not-found";
import { cn } from "@/lib/utils";
import { ISSUES_URL } from "./links";

/** The digest Next attaches to server errors, so a report can be matched to the server log. */
export function errorDigest(error: unknown): string | null {
  if (error && typeof error === "object" && "digest" in error && typeof error.digest === "string") return error.digest;
  return null;
}

export function ErrorView({ error, retry }: { error: unknown; retry?: () => void }) {
  const digest = errorDigest(error);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ShellGuard fallback={<ErrorScreen digest={digest} onRetry={retry} bare />}>
      <PublicShell>
        <ErrorScreen digest={digest} onRetry={retry} />
      </PublicShell>
    </ShellGuard>
  );
}

/**
 * The screen itself, props in and UI out. Without `onRetry`, "Try again" reloads the page. `bare` renders
 * its own <main> with the logo, for when there is no shell around it.
 */
export function ErrorScreen({ digest, onRetry, bare = false }: { digest?: string | null; onRetry?: () => void; bare?: boolean }) {
  const t = useT(notFoundCopy);
  const Root = bare ? "main" : "div";
  return (
    <Root
      id={bare ? "main" : undefined}
      className={cn(
        "mx-auto grid w-full max-w-pay justify-items-center gap-8 text-center",
        bare ? "min-h-dvh content-center px-4 py-16" : "pt-10 pb-6 sm:pt-16",
      )}
    >
      {bare && <Logo />}
      <Coin state="waiting" size={88} reducedMotion className="size-[88px]" />
      <div className="grid gap-4 animate-enter [[data-rm]_&]:animate-none">
        <h1 className="text-h1 text-balance">{t("error.title")}</h1>
        <p className="text-lead text-pretty">{t("error.body")}</p>
      </div>
      <div className="grid w-full gap-2 sm:flex sm:flex-wrap sm:justify-center">
        <Button size="lg" onClick={() => (onRetry ? onRetry() : window.location.reload())}>
          <RotateCcw aria-hidden />
          {t("error.retry")}
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/status" transitionTypes={NAV_FORWARD}>
            {t("error.status")}
          </Link>
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href="/" transitionTypes={NAV_BACK}>
            {t("error.home")}
          </Link>
        </Button>
      </div>
      {digest && <ErrorId digest={digest} />}
    </Root>
  );
}

function ErrorId({ digest }: { digest: string }) {
  const t = useT(notFoundCopy);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(id);
  }, [copied]);

  return (
    <div className="grid w-full justify-items-center gap-2 border-t border-stroke pt-5">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-label">{t("error.errorId")}</span>
        <code className="text-mono break-all text-ink-2">{digest}</code>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("error.copy")}
          onClick={() => {
            void navigator.clipboard?.writeText(digest).then(() => setCopied(true), () => {});
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
        <span aria-live="polite" className="sr-only">
          {copied ? t("error.copied") : ""}
        </span>
      </div>
      <p className="text-small text-pretty">
        {t("error.reportLead")}{" "}
        <a
          href={ISSUES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="-my-3 inline-flex min-h-11 items-center rounded-chip font-medium text-ink underline decoration-stroke-strong underline-offset-4 hover:decoration-ink"
        >
          {t("error.reportLink")}
          <ArrowUpRight aria-hidden className="ml-0.5 size-3.5" />
          <span className="sr-only"> ({t("error.newTab")})</span>
        </a>{" "}
        {t("error.reportTail")}
      </p>
    </div>
  );
}

/** Renders `fallback` when the shell throws, so the error page never fails with the thing that broke. */
class ShellGuard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
