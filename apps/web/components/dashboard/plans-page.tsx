"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { PlanDTO } from "@/lib/dto";
import { durationLabel, formatKzt } from "@/lib/format";
import { PageHead } from "@/components/shell/dashboard-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { CopyField } from "@/components/primitives/copy-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "./load-error";
import { useAdmin } from "./use-admin";

/** "Insider KZ · 3 months" → "insider-kz-3-months" (latin only; Cyrillic titles get a fallback). */
export function slugify(title: string): string {
  const s = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return s || "plan";
}

const PERIODS = [
  { value: "30", label: "Monthly (30 days)" },
  { value: "7", label: "Weekly (7 days)" },
  { value: "365", label: "Yearly (365 days)" },
  { value: "lifetime", label: "Lifetime, one payment" },
];

export function PlansPage() {
  const load = useCallback(() => api.admin.plans(), []);
  const { data: plans, error, refresh, replace } = useAdmin(load);

  return (
    <>
      <PageHead title="Plans" sub="What subscribers can buy. The bot makes a join link for each plan." />
      <div className="grid gap-3.5 lg:grid-cols-[1fr_380px] lg:items-start">
        <div className="grid gap-3.5">
          {!plans ? (
            error ? <LoadError error={error} retry={refresh} /> : <Skeleton className="h-40 rounded-[18px]" />
          ) : plans.length === 0 ? (
            <p className="rounded-[18px] border border-dashed border-stroke-strong p-6 text-sm text-ink-2">No plans yet. Create the first one.</p>
          ) : (
            plans.map((p) => <PlanCard key={p.slug} plan={p} />)
          )}
        </div>
        <NewPlanForm onCreated={(p) => plans && replace([...plans, p])} />
      </div>
    </>
  );
}

function PlanCard({ plan }: { plan: PlanDTO }) {
  return (
    <GlassCard className="grid gap-3 p-4" spotlight={false}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-serif text-2xl leading-none">{plan.title}</p>
          <p className="mt-1 font-mono text-xs text-ink-3">{plan.slug}</p>
        </div>
        <p className="font-mono text-lg num">{formatKzt(plan.price.kzt)}</p>
      </div>
      <dl className="grid grid-cols-3 gap-3 text-[13px]">
        <div><dt className="text-xs text-ink-3">Period</dt><dd>{plan.periodDays === null ? "Lifetime" : durationLabel(plan.periodDays)}</dd></div>
        <div><dt className="text-xs text-ink-3">Grace</dt><dd>{durationLabel(plan.graceDays)}</dd></div>
        <div><dt className="text-xs text-ink-3">Pay ahead</dt><dd>{plan.periodDays === null ? "once" : `up to ${plan.maxPeriods}×`}</dd></div>
      </dl>
      {plan.joinUrl ? (
        <CopyField label="Join link (post it in your channel bio or ads)" value={plan.joinUrl} />
      ) : (
        <p className="text-xs text-ink-3">The bot is making the join link…</p>
      )}
    </GlassCard>
  );
}

function NewPlanForm({ onCreated }: { onCreated: (p: PlanDTO) => void }) {
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [period, setPeriod] = useState("30");
  const [grace, setGrace] = useState("2");
  const [maxPeriods, setMaxPeriods] = useState("12");
  const [busy, setBusy] = useState(false);
  const lifetime = period === "lifetime";
  const priceNum = Number(price.replace(/\s/g, "").replace(",", "."));
  const valid = title.trim().length >= 2 && Number.isFinite(priceNum) && priceNum >= 100 && priceNum <= 10_000_000;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      const plan = await api.admin.createPlan({
        slug: slugify(title),
        title: title.trim(),
        priceKzt: (Math.round(priceNum * 100) / 100).toFixed(2),
        periodDays: lifetime ? null : Number(period),
        graceDays: lifetime ? 0 : Number(grace),
        maxPeriods: lifetime ? 1 : Number(maxPeriods),
      });
      onCreated(plan);
      toast.success(`Plan "${plan.title}" created`);
      setTitle("");
      setPrice("");
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.code === "conflict"
          ? "A plan with this name already exists."
          : err instanceof ApiError && err.code === "invalid"
            ? err.message
            : "Couldn't create the plan.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassCard as="section" className="grid gap-4 p-5" spotlight={false} aria-labelledby="new-plan">
      <h2 id="new-plan" className="font-serif text-2xl leading-none">New plan</h2>
      <form className="grid gap-3.5" onSubmit={submit}>
        <div className="grid gap-1.5">
          <Label htmlFor="title">Title</Label>
          <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Insider KZ" maxLength={60} required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="price">Price, ₸ {lifetime ? "(once)" : "per period"}</Label>
          <Input id="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="2 000" required aria-describedby="price-hint" />
          <p id="price-hint" className="text-xs text-ink-3">Subscribers pay the ZEC equivalent at the day&apos;s rate. From 100 ₸.</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="period">Period</Label>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger id="period" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PERIODS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {!lifetime && (
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="grace">Grace, days</Label>
              <Input id="grace" type="number" min={0} max={14} value={grace} onChange={(e) => setGrace(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="max">Pay ahead up to</Label>
              <Select value={maxPeriods} onValueChange={setMaxPeriods}>
                <SelectTrigger id="max" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 period</SelectItem>
                  <SelectItem value="3">3 periods</SelectItem>
                  <SelectItem value="12">12 periods</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
        <Button type="submit" size="lg" disabled={!valid || busy}>
          <Plus aria-hidden /> Create plan
        </Button>
      </form>
    </GlassCard>
  );
}
