// /tg: the Mini App's one route (.loop/web/miniapp-spec.md §1.1, §5.1). Screens are client state, so
// Telegram's launch data in the URL fragment stays where the SDK reads it.
//   ?mock=creator|subscriber|empty|newcreator   sample data and a fake Telegram (any build, no server calls)
//   &screen=…  &theme=light|dark  &frame=1   (mock only; see lib/tg/nav.ts parseMockScreen)
//   ?open=p_<n>|d_<id>|creator       a screen to open, like the bot's start parameter
// Telegram's script loads only outside mock mode, as an async script: React 19 hoists it into <head> and loads it
// once, in the first HTML and on a client navigation too (a plain <script> in a component logs "Encountered a script
// tag while rendering React component" and never runs on the client). lib/tg/sdk.ts loadTelegramSdk() waits for this
// tag's load (or injects one if it's missing) before anything reads the launch data.

import { Suspense } from "react";
import { TgApp } from "@/components/tg/tg-app";
import type { MockPersona } from "@/lib/tg/api";
import type { TgScheme } from "@/lib/tg/bridge";
import { TG_SDK_URL } from "@/lib/tg/sdk";
import { parseMockPlan } from "@/lib/tg/setup";

type SearchParams = Record<string, string | string[] | undefined>;

const PERSONAS: readonly MockPersona[] = ["creator", "subscriber", "empty", "newcreator", "busy"];

function one(v: string | string[] | undefined, max = 40): string | null {
  const s = Array.isArray(v) ? v[0] : v;
  if (!s) return null;
  const t = s.trim();
  return t && t.length <= max && /^[a-z0-9_-]+$/i.test(t) ? t : null;
}

async function Entry({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const q = await searchParams;
  const m = one(q.mock);
  const mock = m && (PERSONAS as readonly string[]).includes(m) ? (m as MockPersona) : null;
  const th = one(q.theme);
  const theme: TgScheme | null = mock && (th === "light" || th === "dark") ? th : null;
  return (
    <>
      {!mock && <script async src={TG_SDK_URL} />}
      <TgApp mock={mock} screen={mock ? one(q.screen) : null} theme={theme} frame={Boolean(mock) && one(q.frame) === "1"} open={one(q.open)} plan={mock ? parseMockPlan(one(q.price, 8), one(q.period, 10), one(q.paid, 2)) : null} />
    </>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={null}>
      <Entry searchParams={searchParams} />
    </Suspense>
  );
}
