"use client";

// The new-plan tray (flow spec §6.4; job B6): a Tray (bottom sheet below 768 px, a 480 px dialog from 768) with the
// form POST /api/admin/plans takes. The fields and their rules are the server's:
//   Name           text, required, up to 120 characters
//   Link name      prefilled from the name (Cyrillic and Kazakh letters spelled in Latin, as the bot does in
//                  packages/core/src/onboarding.ts slugFromTitle), editable; 2–40 of a-z, 0-9 and dashes, starting
//                  with a letter or digit (zod allows 48, core createPlan 40). A live preview shows {host}/join/{slug}.
//   Price          tenge, up to 2 decimals, above 0 ("2 000", "1500,50" and "1500.50" are all read)
//   Length         segmented: 30 days · Lifetime · Other (1–3650 days)
//   Grace days     0–365, default 2; hidden for a lifetime plan (it never ends; sent as 0)
//   Longest prepay 1–36 periods, default 12 (zod allows 120, core createPlan 36); hidden for lifetime (sent as 1)
//   Channel ID     under "Advanced", optional, up to 64 characters; empty = the server's own channel
// Errors sit under their field (FieldError: red text and icon, aria-invalid + aria-describedby), never in a toast.
// The page checks the rules first and sends nothing while a field is wrong; a 400 from the server ("slug: …", or one
// of core's unprefixed sentences) and a 409 (the link name is taken) land under the field they name, in the reader's
// language. Anything else (no connection, too many tries) shows under the form, next to the action.
// "Create plan" is a StatefulButton: spinner while the POST runs, "Created" for 1200 ms, then the tray closes. The
// plan is handed to `onCreated` the moment the server returns it, so closing the tray early never loses it.

import { useId, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { Tray } from "@/components/primitives/tray";
import { StatefulButton } from "@/components/primitives/stateful-button";
import { useCoinUnit } from "@/components/primitives/network";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiError, type NewPlanInput } from "@/lib/api";
import type { PlanDTO } from "@/lib/dto";
import { useT, type TFunction } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { dashPlans } from "@/lib/i18n/flow/dash-plans";
import { cn } from "@/lib/utils";

// ---------- the rules

/** The form's fields, as POST /api/admin/plans names them (lib/fixtures/dash.ts PlanField is the same union). */
export type PlanField = "title" | "slug" | "priceKzt" | "periodDays" | "graceDays" | "maxPeriods" | "chatId";
const FIELD_ORDER: readonly PlanField[] = ["title", "slug", "priceKzt", "periodDays", "graceDays", "maxPeriods", "chatId"];

type ErrorKey = Exclude<keyof (typeof dashPlans)["en"]["tray"]["errors"], "server">;
export interface PlanErrors {
  fields: Partial<Record<PlanField, ErrorKey>>;
  /** A failure no field owns (network, rate limit, an unknown 400): shown under the form. */
  form: string | null;
}

/** Typed values to start the tray with (previews: lib/fixtures/dash.ts planDraft). */
export interface PlanDraft {
  title: string;
  slug: string;
  priceKzt: string;
  periodDays: number | null;
  graceDays: number;
  maxPeriods: number;
  chatId?: string;
}

export const SLUG_MAX = 40;
const SLUG_RULE = /^[a-z0-9][a-z0-9-]{1,39}$/;
const PRICE_RULE = /^(\d{1,10})(?:[.,](\d{1,2}))?$/;
const INT_RULE = /^\d{1,4}$/;

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ы: "y",
  э: "e", ю: "yu", я: "ya", ә: "a", ғ: "g", қ: "q", ң: "n", ө: "o", ұ: "u", ү: "u", һ: "h", і: "i",
};

/** "Insider KZ · weekly" → "insider-kz-weekly"; «Қазақ тілі» → "qazaq-tili". "" when fewer than 2 characters are left. */
export function slugFromTitle(title: string): string {
  const s = [...title.toLowerCase()]
    .map((ch) => TRANSLIT[ch] ?? ch)
    .join("")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");
  return s.length >= 2 ? s : "";
}

/** "2 000" → "2000.00", "1500,5" → "1500.50"; null when it isn't a tenge amount above 0 with up to 2 decimals. */
export function parsePrice(text: string): string | null {
  const m = PRICE_RULE.exec(text.replace(/[\s\u00a0\u202f']/g, ""));
  if (!m) return null;
  const out = `${m[1]}.${(m[2] ?? "").padEnd(2, "0")}`;
  return Number(out) > 0 ? out : null;
}

function intIn(text: string, min: number, max: number): number | null {
  const s = text.trim();
  if (!INT_RULE.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

const FIELD_PREFIX = /^(title|slug|priceKzt|periodDays|graceDays|maxPeriods|chatId)\s*:\s*([\s\S]*)$/;

/** The words of a field's rule for the server's own sentence about it. */
function keyFor(field: PlanField, detail: string): ErrorKey {
  switch (field) {
    case "title":
      return "title";
    case "slug":
      return /exists|taken/i.test(detail) ? "slugTaken" : "slugFormat";
    case "priceKzt":
      return "price";
    case "periodDays":
      return "period";
    case "graceDays":
      return "grace";
    case "maxPeriods":
      return "maxPeriods";
    case "chatId":
      return /required|default/i.test(detail) ? "chatIdMissing" : "chatIdLong";
  }
}

/** core createPlan's sentences carry no field name (packages/core/src/passes.ts). */
const CORE_SENTENCES: readonly [RegExp, PlanField, ErrorKey][] = [
  [/^Plan name/i, "slug", "slugFormat"],
  [/already exists/i, "slug", "slugTaken"],
  [/^Plan title/i, "title", "title"],
  [/^Telegram channel/i, "chatId", "chatIdMissing"],
  [/^Price/i, "priceKzt", "price"],
  [/^Periods must/i, "maxPeriods", "maxPeriods"],
  [/^Period is/i, "periodDays", "period"],
  [/^Grace/i, "graceDays", "grace"],
];

/** A server answer ("slug: lowercase letters, digits, dashes", "Periods must be between 1 and 36.") → its field. */
export function planFieldError(message: string): { field: PlanField; key: ErrorKey } | null {
  const m = FIELD_PREFIX.exec(message.trim());
  if (m) {
    const field = m[1] as PlanField;
    return { field, key: keyFor(field, m[2]) };
  }
  for (const [re, field, key] of CORE_SENTENCES) if (re.test(message.trim())) return { field, key };
  return null;
}

type CommonT = TFunction<(typeof common)["en"]>;
type PlansT = TFunction<(typeof dashPlans)["en"]>;

function errorsFromFailure(e: unknown, t: PlansT, tc: CommonT): PlanErrors {
  if (e instanceof ApiError) {
    if (e.code === "conflict") return { fields: { slug: "slugTaken" }, form: null };
    if (e.code === "invalid") {
      const hit = planFieldError(e.message);
      return hit ? { fields: { [hit.field]: hit.key }, form: null } : { fields: {}, form: t("tray.errors.server", { message: e.message }) };
    }
    if (e.code === "rate_limited") return { fields: {}, form: tc("error.rateLimited") };
    if (e.code === "unauthorized") return { fields: {}, form: tc("error.unauthorized") };
    if (e.status === 0) return { fields: {}, form: tc("error.network") };
  }
  return { fields: {}, form: tc("error.generic") };
}

/** Errors given as the server's words (previews), as the tray shows them. */
function errorsFromMessages(messages: Partial<Record<PlanField, string>> | undefined): PlanErrors {
  const fields: PlanErrors["fields"] = {};
  for (const f of FIELD_ORDER) {
    const msg = messages?.[f];
    if (!msg) continue;
    fields[f] = planFieldError(msg.includes(":") ? msg : `${f}: ${msg}`)?.key ?? keyFor(f, msg);
  }
  return { fields, form: null };
}

// ---------- the form's state

type Period = "30" | "lifetime" | "other";
interface Form {
  title: string;
  slug: string;
  /** The link name was typed by hand: it stops following the name (until it is cleared). */
  slugEdited: boolean;
  price: string;
  period: Period;
  days: string;
  grace: string;
  maxPeriods: string;
  chatId: string;
  advanced: boolean;
}

const BLANK: Form = {
  title: "",
  slug: "",
  slugEdited: false,
  price: "",
  period: "30",
  days: "",
  grace: "2",
  maxPeriods: "12",
  chatId: "",
  advanced: false,
};

function formFrom(d?: PlanDraft): Form {
  if (!d) return BLANK;
  const period: Period = d.periodDays === null ? "lifetime" : d.periodDays === 30 ? "30" : "other";
  return {
    title: d.title,
    slug: d.slug,
    slugEdited: d.slug !== slugFromTitle(d.title),
    price: d.priceKzt,
    period,
    days: period === "other" && d.periodDays !== null ? String(d.periodDays) : "",
    grace: String(d.graceDays),
    maxPeriods: String(d.maxPeriods),
    chatId: d.chatId ?? "",
    advanced: Boolean(d.chatId),
  };
}

/** The page's own check, the server's rules; nothing is sent while a field is wrong. */
function check(f: Form, taken: readonly string[]): PlanErrors["fields"] {
  const e: PlanErrors["fields"] = {};
  const title = f.title.trim();
  if (!title || title.length > 120) e.title = "title";
  if (!SLUG_RULE.test(f.slug)) e.slug = "slugFormat";
  else if (taken.includes(f.slug)) e.slug = "slugTaken";
  if (parsePrice(f.price) === null) e.priceKzt = "price";
  if (f.period === "other" && intIn(f.days, 1, 3650) === null) e.periodDays = "period";
  if (f.period !== "lifetime") {
    if (intIn(f.grace, 0, 365) === null) e.graceDays = "grace";
    if (intIn(f.maxPeriods, 1, 36) === null) e.maxPeriods = "maxPeriods";
  }
  if (f.chatId.trim().length > 64) e.chatId = "chatIdLong";
  return e;
}

function inputOf(f: Form): NewPlanInput {
  const lifetime = f.period === "lifetime";
  const chatId = f.chatId.trim();
  return {
    slug: f.slug,
    title: f.title.trim(),
    priceKzt: parsePrice(f.price) ?? "0",
    periodDays: lifetime ? null : f.period === "30" ? 30 : Number(f.days.trim()),
    graceDays: lifetime ? 0 : Number(f.grace.trim()),
    maxPeriods: lifetime ? 1 : Number(f.maxPeriods.trim()),
    ...(chatId ? { chatId } : {}),
  };
}

const noop = () => () => {};
const NO_ERRORS: PlanErrors = { fields: {}, form: null };

/** Thrown to put "Create plan" back to idle when the page's own check fails (nothing was sent). */
const INVALID = Symbol("invalid");

// ---------- the tray

export interface PlanTrayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** POST /api/admin/plans (useAdminApi().post.createPlan; previews answer locally). */
  onCreate: (input: NewPlanInput) => Promise<PlanDTO>;
  /** The server's plan, as soon as it answers (before the tray closes). */
  onCreated: (plan: PlanDTO) => void;
  /** Link names already used: checked before anything is sent. */
  takenSlugs?: readonly string[];
  /** The values (and the server's errors) the tray opens with: previews of §6.9 plan-tray and plan-tray-errors. */
  initialDraft?: PlanDraft;
  initialErrors?: Partial<Record<PlanField, string>>;
}

export function PlanTray({ open, onOpenChange, onCreate, onCreated, takenSlugs = [], initialDraft, initialErrors }: PlanTrayProps) {
  const t = useT(dashPlans);
  const tc = useT(common);
  const unit = useCoinUnit();
  const uid = useId();
  const id = (part: string) => `${uid}-${part}`;
  const host = useSyncExternalStore(noop, () => window.location.host, () => "");

  const [form, setForm] = useState<Form>(() => formFrom(initialDraft));
  const [errors, setErrors] = useState<PlanErrors>(() => errorsFromMessages(initialErrors));
  // Each opening starts from the given draft (a blank form live): adjust state while rendering, no effect.
  const [shownOpen, setShownOpen] = useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) {
      setForm(formFrom(initialDraft));
      setErrors(errorsFromMessages(initialErrors));
    }
  }

  const lifetime = form.period === "lifetime";
  // A channel error always shows, even if "Advanced" was closed when it came back.
  const advancedOpen = form.advanced || Boolean(errors.fields.chatId);

  /** Change fields; an edited field's error goes (the form-level line too: the next try will say again). */
  const edit = (patch: Partial<Form>, fields: PlanField[]) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      if (!e.form && !fields.some((f) => e.fields[f])) return e;
      const next = { ...e.fields };
      for (const f of fields) delete next[f];
      return { fields: next, form: null };
    });
  };

  const onTitle = (title: string) =>
    edit(form.slugEdited ? { title } : { title, slug: slugFromTitle(title) }, form.slugEdited ? ["title"] : ["title", "slug"]);
  const onSlug = (raw: string) => {
    const slug = raw.toLowerCase().replace(/\s+/g, "-").slice(0, SLUG_MAX);
    edit({ slug, slugEdited: slug !== "" }, ["slug"]);
  };

  const fieldEl: Record<PlanField, string> = {
    title: id("title"),
    slug: id("slug"),
    priceKzt: id("price"),
    periodDays: form.period === "other" ? id("days") : id("period"),
    graceDays: id("grace"),
    maxPeriods: id("max"),
    chatId: id("chat"),
  };

  const focusFirst = (fields: PlanErrors["fields"]) => {
    const first = FIELD_ORDER.find((f) => fields[f]);
    if (!first) return;
    // after the error lines (and, for the channel, the Advanced section) are on screen
    requestAnimationFrame(() => {
      const el = document.getElementById(fieldEl[first]);
      const target = el?.matches("input") ? el : el?.querySelector<HTMLElement>("[data-state=on], button");
      target?.focus();
    });
  };

  async function submit() {
    const found = check(form, takenSlugs);
    if (Object.keys(found).length > 0) {
      setErrors({ fields: found, form: null });
      focusFirst(found);
      throw INVALID;
    }
    setErrors(NO_ERRORS);
    try {
      const plan = await onCreate(inputOf(form));
      onCreated(plan);
    } catch (e) {
      const next = errorsFromFailure(e, t, tc);
      setErrors(next);
      focusFirst(next.fields);
      throw e;
    }
  }

  // Enter in any field sends the form through the same button (its spinner and "Created" included).
  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    document.querySelector<HTMLButtonElement>(`[data-plan-submit="${uid}"]`)?.click();
  };

  const err = (f: PlanField) => (errors.fields[f] ? t(`tray.errors.${errors.fields[f]!}`) : null);
  const described = (...ids: (string | false | null | undefined)[]) => ids.filter(Boolean).join(" ") || undefined;

  const footer = (
    <>
      <StatefulButton
        data-plan-submit={uid}
        size="lg"
        className="w-full md:w-auto"
        icon={<Plus aria-hidden />}
        label={t("tray.submit")}
        doneLabel={t("tray.done")}
        onAction={submit}
        onError={() => {}}
        onDone={() => onOpenChange(false)}
      />
      <Button type="button" variant="ghost" size="lg" className="w-full md:order-first md:w-auto" onClick={() => onOpenChange(false)}>
        {tc("button.cancel")}
      </Button>
    </>
  );

  return (
    <Tray open={open} onOpenChange={onOpenChange} title={t("tray.title")} footer={footer}>
      <form noValidate className="grid gap-5 pt-1" onSubmit={(e) => e.preventDefault()} onKeyDown={onKeyDown}>
        {/* Name */}
        <Field
          label={t("tray.fields.title.label")}
          htmlFor={fieldEl.title}
          help={<p id={id("title-help")}>{t("tray.fields.title.help")}</p>}
          error={<FieldError id={id("title-err")}>{err("title")}</FieldError>}
        >
          <Input
            id={fieldEl.title}
            value={form.title}
            maxLength={120}
            autoComplete="off"
            placeholder={t("tray.fields.title.placeholder")}
            aria-invalid={Boolean(errors.fields.title) || undefined}
            aria-describedby={described(errors.fields.title && id("title-err"), id("title-help"))}
            onChange={(e) => onTitle(e.target.value)}
          />
        </Field>

        {/* Link name, with the live preview of the web link */}
        <Field
          label={t("tray.fields.slug.label")}
          htmlFor={fieldEl.slug}
          help={
            <>
              <p id={id("slug-url")} data-slot="slug-preview" className="break-all text-ink-2 tabular-nums">
                {host}/join/
                {/* a link name the server would refuse stays muted, so it never reads as a working link */}
                <span className={SLUG_RULE.test(form.slug) ? "font-medium text-ink" : "text-ink-3"}>{form.slug || t("tray.fields.slug.empty")}</span>
              </p>
              {/* the error under the field already says what to type, so the rule shows only without one */}
              {!errors.fields.slug && <p id={id("slug-help")}>{t("tray.fields.slug.help")}</p>}
            </>
          }
          error={<FieldError id={id("slug-err")}>{err("slug")}</FieldError>}
        >
          <Input
            id={fieldEl.slug}
            value={form.slug}
            maxLength={SLUG_MAX}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
            aria-invalid={Boolean(errors.fields.slug) || undefined}
            aria-describedby={described(errors.fields.slug && id("slug-err"), id("slug-url"), !errors.fields.slug && id("slug-help"))}
            onChange={(e) => onSlug(e.target.value)}
          />
        </Field>

        {/* Price in tenge */}
        <Field
          label={t("tray.fields.price.label")}
          htmlFor={fieldEl.priceKzt}
          help={<p id={id("price-help")}>{t("tray.fields.price.help", { unit })}</p>}
          error={<FieldError id={id("price-err")}>{err("priceKzt")}</FieldError>}
        >
          <div className="relative">
            <Input
              id={fieldEl.priceKzt}
              value={form.price}
              inputMode="decimal"
              autoComplete="off"
              placeholder={t("tray.fields.price.placeholder")}
              className="pr-10 tabular-nums"
              aria-invalid={Boolean(errors.fields.priceKzt) || undefined}
              aria-describedby={described(errors.fields.priceKzt && id("price-err"), id("price-help"))}
              onChange={(e) => edit({ price: e.target.value }, ["priceKzt"])}
            />
            <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3.5 grid place-items-center text-body text-ink-2">
              ₸
            </span>
          </div>
        </Field>

        {/* Length: 30 days · Lifetime · Other */}
        <div className="grid gap-2">
          <span id={id("period-label")} className="text-small font-medium text-ink-2">
            {t("tray.fields.period.label")}
          </span>
          <ToggleGroup
            id={id("period")}
            type="single"
            value={form.period}
            aria-labelledby={id("period-label")}
            onValueChange={(v) => v && edit({ period: v as Period }, ["periodDays", "graceDays", "maxPeriods"])}
            className="w-full"
          >
            {(
              [
                ["30", "days30"],
                ["lifetime", "lifetime"],
                ["other", "other"],
              ] as const
            ).map(([value, key]) => (
              <ToggleGroupItem key={value} value={value} className="h-11 min-w-0 flex-1 px-2 sm:h-10">
                {t(`tray.fields.period.${key}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {lifetime && <p className="text-small text-ink-2">{t("tray.fields.period.lifetimeHelp")}</p>}
          {form.period === "other" && (
            <div className="grid gap-1.5 pt-1">
              <Label htmlFor={id("days")}>{t("tray.fields.period.days")}</Label>
              <Input
                id={id("days")}
                value={form.days}
                inputMode="numeric"
                autoComplete="off"
                placeholder="7"
                className="max-w-32 tabular-nums"
                aria-invalid={Boolean(errors.fields.periodDays) || undefined}
                aria-describedby={described(errors.fields.periodDays && id("days-err"), id("days-help"))}
                onChange={(e) => edit({ days: e.target.value }, ["periodDays"])}
              />
              <p id={id("days-help")} className="text-small text-ink-2">
                {t("tray.fields.period.daysHelp")}
              </p>
            </div>
          )}
          <FieldError id={id("days-err")}>{err("periodDays")}</FieldError>
        </div>

        {!lifetime && (
          // Side by side when the tray is wide enough; a subgrid lines up the labels, inputs, errors and help.
          <div className="grid gap-5 @sm:grid-cols-2 @sm:grid-rows-[repeat(4,auto)] @sm:gap-x-4 @sm:gap-y-1.5">
            <Field
              paired
              label={t("tray.fields.grace.label")}
              htmlFor={fieldEl.graceDays}
              help={<p id={id("grace-help")}>{t("tray.fields.grace.help")}</p>}
              error={<FieldError id={id("grace-err")}>{err("graceDays")}</FieldError>}
            >
              <Input
                id={fieldEl.graceDays}
                value={form.grace}
                inputMode="numeric"
                autoComplete="off"
                className="max-w-32 tabular-nums"
                aria-invalid={Boolean(errors.fields.graceDays) || undefined}
                aria-describedby={described(errors.fields.graceDays && id("grace-err"), id("grace-help"))}
                onChange={(e) => edit({ grace: e.target.value }, ["graceDays"])}
              />
            </Field>
            <Field
              paired
              label={t("tray.fields.maxPeriods.label")}
              htmlFor={fieldEl.maxPeriods}
              help={<p id={id("max-help")}>{t("tray.fields.maxPeriods.help")}</p>}
              error={<FieldError id={id("max-err")}>{err("maxPeriods")}</FieldError>}
            >
              <Input
                id={fieldEl.maxPeriods}
                value={form.maxPeriods}
                inputMode="numeric"
                autoComplete="off"
                className="max-w-32 tabular-nums"
                aria-invalid={Boolean(errors.fields.maxPeriods) || undefined}
                aria-describedby={described(errors.fields.maxPeriods && id("max-err"), id("max-help"))}
                onChange={(e) => edit({ maxPeriods: e.target.value }, ["maxPeriods"])}
              />
            </Field>
          </div>
        )}

        {/* Advanced: the channel */}
        <div className="grid gap-3 border-t border-stroke pt-3">
          <button
            type="button"
            aria-expanded={advancedOpen}
            aria-controls={id("advanced")}
            onClick={() => setForm((f) => ({ ...f, advanced: !advancedOpen }))}
            className="-mx-2 flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 text-ui font-medium text-ink-2 transition-colors duration-(--dur-ui) ease-q outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-(--focus)"
          >
            <ChevronRight
              aria-hidden
              className={cn(
                "size-4 transition-transform duration-(--dur-ui) ease-q motion-reduce:transition-none [[data-rm]_&]:transition-none",
                advancedOpen && "rotate-90",
              )}
            />
            {t("tray.fields.advanced")}
          </button>
          <div id={id("advanced")} hidden={!advancedOpen}>
            <Field
              label={
                <>
                  {t("tray.fields.chatId.label")}
                  <span className="font-normal text-ink-2">· {t("tray.optional")}</span>
                </>
              }
              htmlFor={fieldEl.chatId}
              help={<p id={id("chat-help")}>{t("tray.fields.chatId.help")}</p>}
              error={<FieldError id={id("chat-err")}>{err("chatId")}</FieldError>}
            >
              <Input
                id={fieldEl.chatId}
                value={form.chatId}
                maxLength={64}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={t("tray.fields.chatId.placeholder")}
                className="tabular-nums"
                aria-invalid={Boolean(errors.fields.chatId) || undefined}
                aria-describedby={described(errors.fields.chatId && id("chat-err"), id("chat-help"))}
                onChange={(e) => edit({ chatId: e.target.value }, ["chatId"])}
              />
            </Field>
          </div>
        </div>

        {/* A failure no field owns, next to the action */}
        <FieldError id={id("form-err")}>{errors.form}</FieldError>
      </form>
    </Tray>
  );
}

/** Label, control, the error under it, then the help. `paired`: one of two columns sharing the parent's 4 rows. */
function Field({
  label,
  htmlFor,
  help,
  error,
  paired = false,
  children,
}: {
  label: ReactNode;
  htmlFor: string;
  help?: ReactNode;
  error?: ReactNode;
  paired?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("grid content-start gap-1.5", paired && "@sm:row-span-4 @sm:grid-rows-subgrid @sm:gap-y-1.5")}>
      {/* paired: a one-line label sits on the input when the other column's label wraps */}
      <Label htmlFor={htmlFor} className={cn("flex-wrap gap-x-1.5 gap-y-0", paired && "@sm:self-end")}>
        {label}
      </Label>
      {children}
      {/* paired: the error keeps its row even when empty, so both columns' help lines stay level */}
      {paired ? <div className="min-w-0">{error}</div> : error}
      {help && <div className="grid gap-1 text-small text-ink-2">{help}</div>}
    </div>
  );
}
