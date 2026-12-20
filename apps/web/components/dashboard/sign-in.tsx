"use client";

// The creator sign-in card (flow spec §6.1; job B1). DashboardShell shows it when this tab has no admin token and
// no sample flag.
//   label "Creator dashboard" · h1 · body · token field (h-12, Geist Mono, show/hide 44) · Sign in (StatefulButton)
//   · a hairline "or" · "Look around with sample data" (full width).
// The token is checked with one cheap admin GET before it is stored (lib/api.ts verifyToken), so a wrong token, or a
// server with no ADMIN_TOKEN, says so under the field instead of quietly showing the form again (W7, W50). Errors sit
// under the field with AlertCircle: red for a refused token (401, a real failure); a busy server (429), no connection
// and an empty field read in plain text. On success, or on the sample button, the card folds (height and opacity,
// 320 ms; an opacity fade under reduced motion) and the shell lets the overview rise in its place.

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { AlertCircle, Compass, Eye, EyeOff, KeyRound } from "lucide-react";
import { StatefulButton } from "@/components/primitives/stateful-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api";
import { clearAdminRefused, peekAdminRefused } from "@/lib/admin-token";
import { useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { dashShell } from "@/lib/i18n/flow/dash-shell";
import { cn } from "@/lib/utils";

/**
 * What can go wrong, in the order the card checks: an empty field, then the server's answer. "private": the admin API
 * answers 404, as the public edge does (infra/homeserver/Caddyfile keeps /api/admin* off the public address), so no
 * token can work here and the sample is the way in.
 */
export type SignInError = "empty" | "unauthorized" | "rate_limited" | "network" | "private" | "generic";

export interface SignInProps {
  /** The server accepted the token; the card has folded. Store it (setAdminToken). */
  onSignedIn: (token: string) => void;
  /** "Look around with sample data"; the card has folded. Turn sample mode on. */
  onSample: () => void;
  /** Preview routes (/styleguide/flow/dash/signin-refused): open with this error under the field. */
  initialError?: SignInError;
  /** Preview routes: Sign in sends nothing and answers with `initialError` (or a refusal). */
  preview?: boolean;
  className?: string;
}

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** If the fold can't finish (a hidden tab pauses animation frames), leave anyway. */
const FOLD_FALLBACK_MS = 700;

class SignInFail extends Error {
  constructor(public kind: SignInError) {
    super(kind);
  }
}

function kindOf(err: unknown): SignInError {
  if (!(err instanceof ApiError)) return "generic";
  if (err.code === "unauthorized") return "unauthorized";
  if (err.code === "rate_limited") return "rate_limited";
  if (err.status === 404 || err.code === "not_found") return "private";
  if (err.status === 0) return "network";
  return "generic";
}

export function SignIn({ onSignedIn, onSample, initialError, preview = false, className }: SignInProps) {
  const t = useT(common);
  const ts = useT(dashShell);
  const ids = useId();
  const reduced = useReducedMotionConfig() === true;
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<SignInError | null>(initialError ?? null);
  // Signed out because the server refused the stored token (lib/api.ts noteAdminRefused): say why, once.
  const [expired] = useState(() => !preview && peekAdminRefused());
  useEffect(() => {
    if (!preview) clearAdminRefused();
  }, [preview]);

  const [leaving, setLeaving] = useState<null | "signin" | "sample">(null);
  const token = useRef("");
  const left = useRef(false);

  function finish() {
    if (!leaving || left.current) return;
    left.current = true;
    if (leaving === "signin") onSignedIn(token.current);
    else onSample();
  }
  const finishLate = useEffectEvent(finish);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(finishLate, FOLD_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  async function signIn() {
    if (leaving) return;
    const v = value.trim();
    if (!v) throw new SignInFail("empty");
    if (preview) throw new SignInFail(initialError && initialError !== "empty" ? initialError : "unauthorized");
    try {
      await api.admin.verifyToken(v);
    } catch (err) {
      throw new SignInFail(kindOf(err));
    }
    setError(null);
    token.current = v;
    setLeaving("signin");
  }

  const message =
    error === "empty"
      ? t("dashboard.tokenEmpty")
      : error === "unauthorized"
        ? t("dashboard.refused")
        : error === "rate_limited"
          ? t("error.rateLimited")
          : error === "network"
            ? t("error.network")
            : error === "private"
              ? ts("signIn.private")
              : error === "generic"
                ? t("error.generic")
                : null;
  const refused = error === "unauthorized";
  const inputId = `${ids}-token`;
  const errorId = `${ids}-error`;

  return (
    <motion.div
      initial={false}
      animate={leaving ? (reduced ? { opacity: 0 } : { height: 0, opacity: 0 }) : { height: "auto", opacity: 1 }}
      transition={reduced ? { duration: 0.15, ease: "linear" } : { duration: 0.32, ease: EASE }}
      onAnimationComplete={finish}
      className={cn("w-full max-w-[480px] min-w-0", leaving && "pointer-events-none overflow-hidden", className)}
      data-leaving={leaving ?? undefined}
    >
      <section aria-labelledby={`${ids}-title`} className="surface grid rounded-hero p-5 sm:p-8">
        <p className="text-label">{ts("signIn.label")}</p>
        <h1 id={`${ids}-title`} className="mt-2 text-h1">
          {t("dashboard.signInTitle")}
        </h1>
        <p className="mt-2 text-body text-ink-2">{t("dashboard.signInBody")}</p>

        {expired && !error && (
          <p role="status" className="mt-5 flex items-start gap-2 rounded-control border border-stroke-strong px-3 py-2.5 text-small text-ink">
            <AlertCircle className="mt-[0.2em] size-4 shrink-0" aria-hidden />
            {t("dashboard.expiredSession")}
          </p>
        )}

        <form className="mt-5 grid" onSubmit={(e) => e.preventDefault()} noValidate>
          <Label htmlFor={inputId}>{t("dashboard.tokenLabel")}</Label>
          <div className="relative mt-2">
            <Input
              id={inputId}
              type={show ? "text" : "password"}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={value}
              aria-invalid={refused || undefined}
              aria-describedby={message ? errorId : undefined}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              className="h-12 pr-12 font-mono sm:h-12"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? ts("signIn.hide") : ts("signIn.show")}
              aria-pressed={show}
              aria-controls={inputId}
              className="absolute top-0.5 right-0.5 inline-flex size-11 items-center justify-center rounded-control text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:bg-glass-strong hover:text-ink"
            >
              {show ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
            </button>
          </div>
          {/* Always in the tree, so a new message is announced when it appears. */}
          <div aria-live="assertive">
            {message && (
              <p id={errorId} className={cn("mt-2 flex items-start gap-1.5 text-small", refused ? "text-danger" : "text-ink")}>
                <AlertCircle className="mt-[0.2em] size-3.5 shrink-0" aria-hidden />
                <span>{message}</span>
              </p>
            )}
          </div>

          <StatefulButton
            type="submit"
            size="lg"
            className="mt-4 w-full"
            icon={<KeyRound aria-hidden />}
            label={t("button.signIn")}
            doneLabel={ts("signIn.signedIn")}
            onAction={signIn}
            onError={(e) => setError(e instanceof SignInFail ? e.kind : "generic")}
          />
        </form>

        <div className="mt-3 flex items-center gap-3 text-small text-ink-3" aria-hidden>
          <span className="h-px flex-1 bg-stroke" />
          {ts("signIn.or")}
          <span className="h-px flex-1 bg-stroke" />
        </div>

        <Button type="button" variant="secondary" size="lg" className="mt-3 h-auto min-h-12 w-full py-3 whitespace-normal sm:h-auto sm:min-h-11" onClick={() => !leaving && setLeaving("sample")}>
          <Compass aria-hidden className="max-[359px]:hidden" />
          <span className="text-balance">{ts("signIn.sample")}</span>
        </Button>
      </section>
    </motion.div>
  );
}
