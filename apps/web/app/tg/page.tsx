// /tg: the Mini App's one route (.loop/web/miniapp-spec.md §1.1, §5.1). Screens are client state, so
// Telegram's launch data in the URL fragment stays where the SDK reads it.
//   ?mock=creator|subscriber|empty   sample data and a fake Telegram (any build, no server calls)
//   &screen=…  &theme=light|dark  &frame=1   (mock only; see lib/tg/nav.ts parseMockScreen)
//   ?open=p_<n>|d_<id>|creator       a screen to open, like the bot's start parameter
// Telegram's script loads only outside mock mode, as a plain parser-blocking script (§2.1: the docs ask for
// it before other scripts; without `async` React 19 leaves it in place). lib/tg/sdk.ts adds it if it's missing.

import { Suspense } from "react";
import { TgApp } from "@/components/tg/tg-app";
import type { MockPersona } from "@/lib/tg/api";
import type { TgScheme } from "@/lib/tg/bridge";
import { TG_SDK_URL } from "@/lib/tg/sdk";

type SearchParams = Record<string, string | string[] | undefined>;

const PERSONAS: readonly MockPersona[] = ["creator", "subscriber", "empty"];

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
      {/* eslint-disable-next-line @next/next/no-sync-scripts -- Telegram's SDK must run before the app reads launch data */}
      {!mock && <script src={TG_SDK_URL} />}
      <TgApp mock={mock} screen={mock ? one(q.screen) : null} theme={theme} frame={Boolean(mock) && one(q.frame) === "1"} open={one(q.open)} />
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
