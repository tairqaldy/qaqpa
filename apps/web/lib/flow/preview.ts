// The preview harness, its pure half (.loop/web/flow-spec.md §1.6, D9, D14; job F6). No React here, so
// server route files, client components and tests can all import it. The React half (PreviewFrame,
// useNow, usePreview, useReplay) is components/preview/preview-frame.tsx.
//
// Every /styleguide/flow/<area>/<fixture> page reads this query:
//   ?now=2026-12-20T15:00:00Z  freezes the clock at that moment (default: the fixture's own `now`)
//   ?rm=1                      forces reduced motion: MotionConfig "always" and data-rm on <html>
//   ?lang=ru|kk                the language (proxy.ts and the root layout handle it; nothing to do here)
//   ?prev=<status>             replays a change: the screen mounts with that status and swaps to the
//                              fixture 600 ms later (the You're in gate, the fold, the vault)
//   ?stored=<status>           writes this device's memory before the screen mounts and passes no prev:
//                              the reload after the wallet hand-off (D14 for a pass, §4.1 for a deal)
//   ?from=start                read by the area's page (the pass page's coach marks, §3.16)
// The index of every preview (/styleguide/flow) is built from PREVIEW_CATALOG below.

import type { DealRole, DealStatus, PassStatus } from "@/lib/dto";
import { defineDict, type Strings } from "@/lib/i18n/core";

// ---------- areas and the catalog of fixtures

/** `area` of /styleguide/flow/<area>/<name>. kit and skeleton pages are listed too (§1.6). */
export type PreviewArea = "pass" | "deal" | "join" | "states" | "skeleton" | "kit" | "dash" | "esep";

/** Index order: the screens of part A first, then the kit, then part B (dashboard and Esep). */
export const PREVIEW_AREAS: readonly PreviewArea[] = ["pass", "deal", "join", "states", "skeleton", "kit", "dash", "esep"];

/** Areas whose routes part B of the build adds (jobs B7 and E3). The index probes them before linking. */
export const PART_B_AREAS: readonly PreviewArea[] = ["dash", "esep"];

/** One preview: its name in the spec's tables and the query that makes it show its state (no "?"). */
export interface PreviewEntry {
  name: string;
  query?: string;
}

/** Where each area's list comes from in the spec, and the route it previews. Code, so never translated. */
export const PREVIEW_SOURCE: Record<PreviewArea, { route: string | null; section: string }> = {
  pass: { route: "/p/[token]", section: "§3.18" },
  deal: { route: "/d/[token]", section: "§4.14" },
  join: { route: "/join/[slug]", section: "§5.6" },
  states: { route: null, section: "§7.3 · §7.4" },
  skeleton: { route: null, section: "§7.1" },
  kit: { route: null, section: "§1.4 · §13" },
  dash: { route: "/dashboard", section: "§6.9" },
  esep: { route: "/dashboard/esep", section: "§6.9" },
};

const names = (list: string): PreviewEntry[] => list.trim().split(/\s+/).map((name) => ({ name }));

/** Every fixture and kit name of the flow spec, in the order of its tables. */
export const PREVIEW_CATALOG: Record<PreviewArea, readonly PreviewEntry[]> = {
  // §3.18
  pass: [
    { name: "awaiting" },
    { name: "awaiting-practice", query: "from=start" },
    { name: "awaiting-hold-ending" },
    { name: "seen" },
    { name: "partial" },
    { name: "youre-in", query: "prev=seen" },
    { name: "youre-in-start", query: "prev=seen&from=start" },
    { name: "youre-in-return", query: "stored=seen" },
    { name: "renewed-from-grace", query: "stored=grace" },
    ...names(`active active-renew-tray grace expired lifetime forget-confirm forget-confirm-partial forget-refused deleted offline demo-awaiting
      forget-telegram transparent renew-paused`),
  ],
  // §4.14
  deal: [
    ...names(`bot-step-offered-creator bot-step-offered-other pay-buyer seen-buyer seen-buyer-channel partial-buyer wait-seller
      seen-seller-channel held-buyer-service bot-step-deliver handover-seller handover-buyer bot-step-verdict
      delivered-buyer-last-hours delivered-seller disputed-buyer disputed-seller disputed-channel-bot received releasing-sent
      payout-failed refunding-buyer`),
    { name: "released-seller", query: "prev=releasing" },
    ...names(`released-buyer refunded-buyer cancelled expired demo-offered-other demo-verdict`),
    { name: "held-return", query: "stored=awaiting_payment" },
  ],
  // §5.6
  join: names(`monthly practice lifetime error-429 plan-404`),
  // §7.3, §7.4
  states: names(`404-page 404-pass 404-deal 404-plan error load-error`),
  // §7.1
  skeleton: names(`pass deal join overview ledger deals esep`),
  // §13: one kit page per primitive or part job
  kit: names(`status money live trays pay pass-cards pass-info pass-guide records deal-info deal-bot deal-pay deal-held deal-final deal-timeline`),
  // §6.9
  dash: names(`signin signin-refused overview overview-empty overview-complete plans plan-tray plan-tray-errors ledger ledger-sheet
    ledger-empty deals-needs-you deals-resolve-tray`),
  esep: names(`esep-ready esep-steps esep-report esep-report-fallback esep-no-income print`),
};

/** "/styleguide/flow/pass/awaiting" */
export function previewPath(area: PreviewArea, name: string): string {
  return `/styleguide/flow/${area}/${name}`;
}

/**
 * The link to a preview: its own query, plus `rm=1` and `now` carried over from the index when they are set.
 * previewHref("pass", { name: "youre-in", query: "prev=seen" }, { rm: true }) → ".../pass/youre-in?prev=seen&rm=1"
 */
export function previewHref(area: PreviewArea, entry: PreviewEntry, carry: { rm?: boolean; now?: string | null } = {}): string {
  const q = new URLSearchParams(entry.query ?? "");
  if (carry.now) q.set("now", carry.now);
  if (carry.rm) q.set("rm", "1");
  const s = q.toString();
  return s ? `${previewPath(area, entry.name)}?${s}` : previewPath(area, entry.name);
}

// ---------- the query

/** A page's searchParams (as Next hands them to page.tsx) or the browser's URLSearchParams. */
export type QueryInput = URLSearchParams | Record<string, string | string[] | undefined> | null | undefined;

export interface PreviewQuery {
  /** ?now in ms; null when absent or not a date. */
  now: number | null;
  /** ?rm=1 */
  rm: boolean;
  /** ?prev: a status to replay from. */
  prev: string | null;
  /** ?stored: a status to write to the device memory first. */
  stored: string | null;
  /** ?from (start: the pass page's coach marks). */
  from: string | null;
  /** Every other single-valued parameter, for an area's own flags. */
  params: Record<string, string>;
}

/** One value of a query parameter: the first when it repeats; null when absent. */
export function readParam(q: QueryInput, key: string): string | null {
  if (!q) return null;
  if (q instanceof URLSearchParams) return q.get(key);
  const v = q[key];
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

/** ISO date, a Date or ms → ms; null for anything that isn't a time. "1766242800000" (digits) reads as ms. */
export function toMs(at: string | number | Date | null | undefined): number | null {
  if (at === null || at === undefined || at === "") return null;
  if (at instanceof Date) return Number.isFinite(at.getTime()) ? at.getTime() : null;
  if (typeof at === "number") return Number.isFinite(at) ? at : null;
  const ms = /^\d{10,}$/.test(at.trim()) ? Number(at.trim()) : Date.parse(at);
  return Number.isFinite(ms) ? ms : null;
}

/** Status-like words only (awaiting, awaiting_payment, start); anything else is ignored. */
const WORD = /^[a-z][a-z_]{1,31}$/;
const word = (v: string | null): string | null => (v && WORD.test(v) ? v : null);

export function parsePreviewQuery(q: QueryInput): PreviewQuery {
  const params: Record<string, string> = {};
  if (q instanceof URLSearchParams) q.forEach((v, k) => (params[k] ??= v));
  else if (q) for (const k of Object.keys(q)) {
    const v = readParam(q, k);
    if (v !== null) params[k] = v;
  }
  const rm = readParam(q, "rm");
  return {
    now: toMs(readParam(q, "now")),
    rm: rm === "1" || rm === "true",
    prev: word(readParam(q, "prev")),
    stored: word(readParam(q, "stored")),
    from: word(readParam(q, "from")),
    params,
  };
}

/** The frozen clock: ?now, else the fixture's `now`; null means a live clock (no fixture clock and no ?now). */
export function previewNow(query: Pick<PreviewQuery, "now">, fixtureNow?: string | number | Date | null): number | null {
  return query.now ?? toMs(fixtureNow);
}

// ---------- ?prev: the replay

/** How long the screen shows the ?prev status before it swaps to the fixture (§1.6). */
export const REPLAY_MS = 600;

export type ReplayPhase = "prev" | "fixture";

/** A screen starts in "prev" only when ?prev names a status. */
export function initialPhase(prev: string | null): ReplayPhase {
  return prev ? "prev" : "fixture";
}

type Timers = { setTimeout: (cb: () => void, ms: number) => unknown; clearTimeout: (id: never) => void };

/** Calls onSwap once, REPLAY_MS after the call; the returned function cancels it (unmount, a new ?prev). */
export function startReplay(onSwap: () => void, ms: number = REPLAY_MS, timers: Timers = globalThis as unknown as Timers): () => void {
  let done = false;
  const id = timers.setTimeout(() => {
    if (done) return;
    done = true;
    onSwap();
  }, ms);
  return () => {
    if (done) return;
    done = true;
    timers.clearTimeout(id as never);
  };
}

// ---------- ?stored: the device memory (D14, §4.1)

/** The fixture's memory slot: a pass by number (with the `exp` it remembers), or one side of a deal. */
export type PreviewMemory =
  | { kind: "pass"; number: number; exp?: string | null }
  | { kind: "deal"; id: number; role: DealRole };

// Records keep these lists complete: a status added to lib/dto.ts fails the type check here.
const PASS_STATUS: Record<PassStatus, true> = { awaiting: true, seen: true, partial: true, active: true, grace: true, expired: true };
const DEAL_STATUS: Record<DealStatus, true> = {
  offered: true, cancelled: true, awaiting_payment: true, expired: true, funded: true, awaiting_transfer: true,
  in_progress: true, delivered: true, verified: true, disputed: true, releasing: true, released: true, refunding: true, refunded: true,
};

/** "qaqpa:pass:" + number (D14; lib/flow/pass-memory.ts uses the same key). */
export const passMemoryKey = (number: number) => `qaqpa:pass:${number}`;
/** "qaqpa:deal:" + id + ":" + role (§4.1; lib/flow/deal-memory.ts uses the same key). */
export const dealMemoryKey = (id: number, role: DealRole) => `qaqpa:deal:${id}:${role}`;

export interface MemoryEntry {
  key: string;
  value: string;
}

/**
 * What ?stored writes. A pass: { last, exp, gate: 0 } (gate 0, so the moment may play). A deal: { last }.
 * null when the status isn't one of that kind's statuses.
 */
export function memoryEntry(memory: PreviewMemory, stored: string | null): MemoryEntry | null {
  if (!stored) return null;
  if (memory.kind === "pass") {
    if (!(stored in PASS_STATUS)) return null;
    return { key: passMemoryKey(memory.number), value: JSON.stringify({ last: stored, exp: memory.exp ?? null, gate: 0 }) };
  }
  if (!(stored in DEAL_STATUS)) return null;
  return { key: dealMemoryKey(memory.id, memory.role), value: JSON.stringify({ last: stored }) };
}

/** localStorage, or null on the server and where it throws (private mode, blocked storage). */
export function browserStorage(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

/** Writes the entry; false when there is no storage or it refuses. Never throws. */
export function seedStorage(storage: Pick<Storage, "setItem"> | null | undefined, entry: MemoryEntry | null): boolean {
  if (!storage || !entry) return false;
  try {
    storage.setItem(entry.key, entry.value);
    return true;
  } catch {
    return false;
  }
}

// ---------- words: the preview label and the index

const NNBSP = "\u202F";
const NBSP = "\u00A0";
const KZT_2000 = `2${NNBSP}000${NBSP}₸`;
const KZT_100 = `100${NBSP}₸`;

const en = {
  /** Bottom-left of every preview: "Preview · pass/awaiting". */
  label: "Preview",
  index: {
    eyebrow: "Style guide · Flow",
    title: "Every flow screen, in every state",
    lead: "Each link renders a real screen from a fixture: no wallet, no network, a frozen clock. Check a state here, or take its screenshot.",
    back: "Style guide",
    total: "{n} previews in {g} groups",
    count: "{n} previews",
    jump: "Groups",
    options: {
      title: "Add to any preview link",
      lang: "Language",
      rm: "Reduced motion: no movement, crossfades only",
      now: "Moves the frozen clock",
      prev: "Starts at that status and changes to the shown state after 600 ms",
      stored: "Writes this device's memory first, like a reload after the wallet",
      toggle: "Reduced motion in every link",
      on: "On",
      off: "Off",
    },
    partB: {
      tag: "Part B",
      note: "Part B of the build adds these screens. Until their routes land, the names are listed here without links.",
      soon: "Not built yet",
    },
  },
  areas: {
    pass: "Pass page",
    deal: "Kepil deal page",
    join: "Plan link",
    states: "Not found and errors",
    skeleton: "Loading",
    kit: "Flow kit",
    dash: "Creator dashboard",
    esep: "Esep, the AI accountant",
  },
  /** The state each preview shows. Keys are the fixture names of PREVIEW_CATALOG. */
  fx: {
    pass: {
      awaiting: "Waiting for payment, with a choice of periods",
      "awaiting-practice": "The practice pass from the guide, with its tip",
      "awaiting-hold-ending": "Waiting for payment: the price holds 4 more min",
      seen: "Payment seen, 0 of 1 confirmation",
      partial: "Partly paid: the rest is still to pay",
      "youre-in": "You're in: the gate opens",
      "youre-in-start": "You're in after the guide: the last tip and the recap",
      "youre-in-return": "You're in after a reload, from this device's memory",
      "renewed-from-grace": "Renewed from the grace period: the gate opens again",
      active: "Active, on a later visit",
      "active-renew-tray": "Active, with the renew tray open",
      grace: "Grace period: the term ended, access stays a few more days",
      expired: "Expired: it can be renewed",
      lifetime: "A lifetime pass, with no end date",
      "forget-confirm": "Expired, with the Delete my data tray open",
      "forget-confirm-partial": "Partly paid, with the delete tray and its warning",
      "forget-refused": "Active: Delete my data isn't allowed yet",
      deleted: "After Delete my data: done",
      offline: "Waiting for payment, with the connection lost",
      "demo-awaiting": "Demo mode: Simulate payment, then the gate opens",
      "forget-telegram": "Expired, held by Telegram: delete it in the bot",
      transparent: "Active, paid from a transparent address",
      "renew-paused": "Renew on a plan that no longer sells passes",
    },
    deal: {
      "bot-step-offered-creator": "Offered, the side that made it: waiting for the other side",
      "bot-step-offered-other": "Offered, the other side: accept in the bot",
      "pay-buyer": "Waiting for payment: the buyer pays into Kepil",
      "seen-buyer": "Payment seen, buyer, a service: 1 confirmation",
      "seen-buyer-channel": "Payment seen, buyer, a channel sale: 3 confirmations",
      "partial-buyer": "Partly paid, buyer: half the price arrived",
      "wait-seller": "Waiting for payment, the seller's view",
      "seen-seller-channel": "Payment seen, seller, a channel sale: hand nothing over yet",
      "held-buyer-service": "Held by Kepil, buyer, a service",
      "bot-step-deliver": "Held by Kepil, seller: mark it delivered in the bot",
      "handover-seller": "Held by Kepil, seller: the four steps to hand over a channel",
      "handover-buyer": "Held by Kepil, buyer: what the bot checks",
      "bot-step-verdict": "Delivered, buyer: confirm or report a problem in the bot",
      "delivered-buyer-last-hours": "Delivered, buyer: in 90 min Kepil pays the seller on its own",
      "delivered-seller": "Delivered, seller: waiting for the buyer",
      "disputed-buyer": "Problem reported, the buyer's view",
      "disputed-seller": "Problem reported, the seller's view",
      "disputed-channel-bot": "Problem reported by the bot: the seller was still an admin",
      received: "Received: Kepil pays out after 10 confirmations",
      "releasing-sent": "Releasing: the payout is sent, with its transaction ID",
      "payout-failed": "Payout delayed: waiting for the operator",
      "refunding-buyer": "Refunding, buyer: the refund is on its way",
      "released-seller": "Released, seller: the vault opens, then the receipt",
      "released-buyer": "Released, the buyer's view",
      "refunded-buyer": "Refunded, buyer: the money is back",
      cancelled: "Cancelled: turned down, or not accepted in time",
      expired: "Expired: not paid in time",
      "demo-offered-other": "Demo mode: accept or decline on the page",
      "demo-verdict": "Demo mode: confirm or report a problem on the page",
      "held-return": "Held by Kepil after a reload: the vault plays from this device's memory",
    },
    join: {
      monthly: `Monthly plan: ${KZT_2000} for 30 days`,
      practice: `The practice plan from the guide: ${KZT_100} for 1 day`,
      lifetime: "A lifetime plan, paid once",
      "error-429": "Too many passes at once: the error under the button",
      "plan-404": "A plan link that doesn't work",
    },
    states: {
      "404-page": "Page not found",
      "404-pass": "A pass link that doesn't work",
      "404-deal": "A deal link that doesn't work",
      "404-plan": "A plan link that doesn't work",
      error: "Something broke on this page",
      "load-error": "Couldn't load: the last good data stays, dimmed",
    },
    skeleton: {
      pass: "The pass page while it loads",
      deal: "The deal page while it loads",
      join: "The plan link page while it loads",
      overview: "The dashboard overview while it loads",
      ledger: "The ledger while it loads",
      deals: "The deals list while it loads",
      esep: "Esep while it loads",
    },
    kit: {
      status: "Status chips, tones and clock words",
      money: "Amounts, addresses, the QR tile and the price hold",
      live: "Network watch, confirmations, rolling digits, clocks and transaction IDs",
      trays: "Trays, buttons, empty states and who sees what",
      pay: "The pay panel, the pay card and the partial card",
      "pass-cards": "Pass cards: seen, you're in, member, grace, expired",
      "pass-info": "Payments, pass facts and the renew tray",
      "pass-guide": "Tips, the recap and Delete my data",
      records: "Receipts and the timeline",
      "deal-info": "Deal head, terms and my address",
      "deal-bot": "The bot step and the demo controls",
      "deal-pay": "Deal pay cards and the seller's wait",
      "deal-held": "Held, hand-over, delivered and problem cards",
      "deal-final": "Payout, final cards and the deal receipt",
      "deal-timeline": "The deal timeline",
    },
    dash: {
      signin: "Sign-in, with the sample data button",
      "signin-refused": "Sign-in refused: the token is wrong",
      overview: "Six months of income, rising; setup 4 of 5",
      "overview-empty": "No income yet",
      "overview-complete": "Setup complete: the service health card takes its place",
      plans: "Plans with their Telegram and web links",
      "plan-tray": "The new plan tray",
      "plan-tray-errors": "The new plan tray, with errors under the fields",
      ledger: "Three days: one stale rate, one simulated payment",
      "ledger-sheet": "A receipt open beside the ledger",
      "ledger-empty": "No payments in the month",
      "deals-needs-you": "One dispute needs you",
      "deals-resolve-tray": "The resolve tray for a dispute",
    },
    esep: {
      "esep-ready": "Ready to draft: what Esep sees",
      "esep-steps": "Drafting, at step 3 of 4",
      "esep-report": "The AI draft, checked against the ledger",
      "esep-report-fallback": "The template draft, when the AI isn't available",
      "esep-no-income": "No income in the month: nothing to draft",
      print: "The print page for your accountant",
    },
  },
};

type Copy = typeof en;

const ru: Strings<Copy> = {
  label: "Предпросмотр",
  index: {
    eyebrow: "Дизайн-система · сценарии",
    title: "Каждый экран сценариев в каждом состоянии",
    lead: "Каждая ссылка показывает настоящий экран на тестовых данных: без кошелька, без сети, с остановленными часами. Здесь можно проверить состояние или снять скриншот.",
    back: "Дизайн-система",
    total: "{n} превью в {g} группах",
    count: "{n} превью",
    jump: "Группы",
    options: {
      title: "Можно добавить к любой ссылке",
      lang: "Язык",
      rm: "Сокращённая анимация: без движения, только плавная смена",
      now: "Переводит остановленные часы",
      prev: "Начинает с этого статуса и через 600 мс переходит к показанному состоянию",
      stored: "Сначала записывает память устройства, как при перезагрузке после кошелька",
      toggle: "Сокращённая анимация во всех ссылках",
      on: "Вкл.",
      off: "Выкл.",
    },
    partB: {
      tag: "Часть B",
      note: "Эти экраны добавит часть B сборки. Пока их маршрутов нет, названия перечислены здесь без ссылок.",
      soon: "Пока не готово",
    },
  },
  areas: {
    pass: "Страница пропуска",
    deal: "Страница сделки Kepil",
    join: "Ссылка на тариф",
    states: "Не найдено и ошибки",
    skeleton: "Загрузка",
    kit: "Компоненты сценариев",
    dash: "Кабинет автора",
    esep: "Esep, ИИ-бухгалтер",
  },
  fx: {
    pass: {
      awaiting: "Ждём оплату, можно выбрать срок",
      "awaiting-practice": "Учебный пропуск из гайда, с подсказкой",
      "awaiting-hold-ending": "Ждём оплату: цена держится ещё 4 мин",
      seen: "Платёж виден, 0 из 1 подтверждения",
      partial: "Оплачено частично: остаток ещё к оплате",
      "youre-in": "Доступ открыт: ворота открываются",
      "youre-in-start": "Доступ открыт после гайда: последняя подсказка и разбор",
      "youre-in-return": "Доступ открыт после перезагрузки, по памяти устройства",
      "renewed-from-grace": "Продлён из льготного периода: ворота открываются снова",
      active: "Активен, повторный визит",
      "active-renew-tray": "Активен, открыто окно продления",
      grace: "Льготный период: срок кончился, доступ остаётся ещё несколько дней",
      expired: "Истёк: можно продлить",
      lifetime: "Пропуск навсегда, без даты окончания",
      "forget-confirm": "Истёк, открыто окно «Удалить мои данные»",
      "forget-confirm-partial": "Оплачено частично, окно удаления с предупреждением",
      "forget-refused": "Активен: удалить данные пока нельзя",
      deleted: "После удаления данных: готово",
      offline: "Ждём оплату, связь потеряна",
      "demo-awaiting": "Демо-режим: симуляция оплаты, затем ворота открываются",
      "forget-telegram": "Истёк, привязан к Telegram: удалить можно в боте",
      transparent: "Активен, оплачен с прозрачного адреса",
      "renew-paused": "Продление тарифа, который больше не продаётся",
    },
    deal: {
      "bot-step-offered-creator": "Предложена, сторона-автор: ждём другую сторону",
      "bot-step-offered-other": "Предложена, другая сторона: принять в боте",
      "pay-buyer": "Ждём оплату: покупатель платит в Kepil",
      "seen-buyer": "Платёж виден, покупатель, услуга: 1 подтверждение",
      "seen-buyer-channel": "Платёж виден, покупатель, продажа канала: 3 подтверждения",
      "partial-buyer": "Оплачено частично, покупатель: пришла половина цены",
      "wait-seller": "Ждём оплату, вид продавца",
      "seen-seller-channel": "Платёж виден, продавец, продажа канала: пока ничего не передавать",
      "held-buyer-service": "Деньги у Kepil, покупатель, услуга",
      "bot-step-deliver": "Деньги у Kepil, продавец: отметить передачу в боте",
      "handover-seller": "Деньги у Kepil, продавец: четыре шага передачи канала",
      "handover-buyer": "Деньги у Kepil, покупатель: что проверяет бот",
      "bot-step-verdict": "Передано, покупатель: подтвердить или сообщить о проблеме в боте",
      "delivered-buyer-last-hours": "Передано, покупатель: через 90 мин Kepil сам заплатит продавцу",
      "delivered-seller": "Передано, продавец: ждём покупателя",
      "disputed-buyer": "Есть проблема, вид покупателя",
      "disputed-seller": "Есть проблема, вид продавца",
      "disputed-channel-bot": "Проблему отметил бот: продавец всё ещё администратор",
      received: "Получено: Kepil выплатит после 10 подтверждений",
      "releasing-sent": "Выплачиваем: выплата отправлена, есть ID транзакции",
      "payout-failed": "Выплата задерживается: ждёт оператора",
      "refunding-buyer": "Возвращаем, покупатель: возврат в пути",
      "released-seller": "Выплачено, продавец: сейф открывается, затем квитанция",
      "released-buyer": "Выплачено, вид покупателя",
      "refunded-buyer": "Возвращено, покупатель: деньги вернулись",
      cancelled: "Отменена: отказ или не принята вовремя",
      expired: "Истекла: не оплачена вовремя",
      "demo-offered-other": "Демо-режим: принять или отклонить на странице",
      "demo-verdict": "Демо-режим: подтвердить или сообщить о проблеме на странице",
      "held-return": "Деньги у Kepil после перезагрузки: сейф по памяти устройства",
    },
    join: {
      monthly: `Тариф на месяц: ${KZT_2000} за 30 дней`,
      practice: `Учебный тариф из гайда: ${KZT_100} за 1 день`,
      lifetime: "Тариф навсегда, оплата один раз",
      "error-429": "Слишком много пропусков сразу: ошибка под кнопкой",
      "plan-404": "Ссылка на тариф не работает",
    },
    states: {
      "404-page": "Страница не найдена",
      "404-pass": "Ссылка на пропуск не работает",
      "404-deal": "Ссылка на сделку не работает",
      "404-plan": "Ссылка на тариф не работает",
      error: "На этой странице что-то сломалось",
      "load-error": "Не удалось загрузить: последние данные остаются, приглушённо",
    },
    skeleton: {
      pass: "Страница пропуска во время загрузки",
      deal: "Страница сделки во время загрузки",
      join: "Страница тарифа во время загрузки",
      overview: "Обзор кабинета во время загрузки",
      ledger: "Журнал во время загрузки",
      deals: "Список сделок во время загрузки",
      esep: "Esep во время загрузки",
    },
    kit: {
      status: "Статусы, тона и слова времени",
      money: "Суммы, адреса, QR и удержание цены",
      live: "Наблюдение за сетью, подтверждения, цифры, время и ID транзакций",
      trays: "Окна, кнопки, пустые состояния и «кто что видит»",
      pay: "Панель оплаты, карточки оплаты и доплаты",
      "pass-cards": "Карточки пропуска: платёж виден, доступ открыт, участник, льготный период, истёк",
      "pass-info": "Платежи, данные пропуска и окно продления",
      "pass-guide": "Подсказки, разбор и удаление данных",
      records: "Квитанции и хронология",
      "deal-info": "Шапка сделки, условия и мой адрес",
      "deal-bot": "Шаг в боте и демо-управление",
      "deal-pay": "Оплата сделки и ожидание продавца",
      "deal-held": "Карточки: деньги у Kepil, передача, передано, проблема",
      "deal-final": "Выплата, итоговые карточки и квитанция сделки",
      "deal-timeline": "Хронология сделки",
    },
    dash: {
      signin: "Вход и кнопка примера",
      "signin-refused": "Вход отклонён: токен неверный",
      overview: "Доход за шесть месяцев растёт, настройка 4 из 5",
      "overview-empty": "Дохода пока нет",
      "overview-complete": "Настройка завершена: на её месте состояние сервиса",
      plans: "Тарифы со ссылками для Telegram и сайта",
      "plan-tray": "Окно нового тарифа",
      "plan-tray-errors": "Окно нового тарифа с ошибками под полями",
      ledger: "Три дня: один устаревший курс, один симулированный платёж",
      "ledger-sheet": "Открытая квитанция рядом с учётом",
      "ledger-empty": "Нет платежей за месяц",
      "deals-needs-you": "Один спор ждёт вашего решения",
      "deals-resolve-tray": "Окно решения спора",
    },
    esep: {
      "esep-ready": "Готово к черновику: что видит Esep",
      "esep-steps": "Черновик составляется, шаг 3 из 4",
      "esep-report": "Черновик ИИ, сверенный с учётом",
      "esep-report-fallback": "Черновик по шаблону, когда ИИ недоступен",
      "esep-no-income": "За месяц нет дохода: составлять нечего",
      print: "Страница печати для бухгалтера",
    },
  },
};

const kk: Strings<Copy> = {
  label: "Алдын ала қарау",
  index: {
    eyebrow: "Дизайн жүйесі · сценарийлер",
    title: "Сценарийлердің әр экраны, әр күйде",
    lead: "Әр сілтеме сынақ деректерімен нақты экранды көрсетеді: әмиянсыз, желісіз, сағаты тоқтатылған. Мұнда күйді тексеруге немесе скриншот түсіруге болады.",
    back: "Дизайн жүйесі",
    total: "{g} топта {n} бет",
    count: "{n} бет",
    jump: "Топтар",
    options: {
      title: "Кез келген сілтемеге қосуға болады",
      lang: "Тіл",
      rm: "Анимация азайтылған: қозғалыссыз, тек біркелкі ауысу",
      now: "Тоқтатылған сағатты жылжытады",
      prev: "Осы күйден басталып, 600 мс кейін көрсетілетін күйге ауысады",
      stored: "Алдымен құрылғы жадына жазады, әмияннан кейін бет қайта жүктелгендей",
      toggle: "Барлық сілтемеде анимация азайтылған",
      on: "Қосулы",
      off: "Өшірулі",
    },
    partB: {
      tag: "B бөлімі",
      note: "Бұл экрандарды құрастырудың B бөлімі қосады. Олардың маршруттары пайда болғанша, атаулары мұнда сілтемесіз тізілген.",
      soon: "Әлі дайын емес",
    },
  },
  areas: {
    pass: "Рұқсатнама беті",
    deal: "Kepil мәміле беті",
    join: "Тариф сілтемесі",
    states: "Табылмады және қателер",
    skeleton: "Жүктелу",
    kit: "Сценарий құрамдастары",
    dash: "Автор кабинеті",
    esep: "Esep, ЖИ бухгалтер",
  },
  fx: {
    pass: {
      awaiting: "Төлем күтілуде, мерзімді таңдауға болады",
      "awaiting-practice": "Нұсқаулықтағы жаттығу рұқсатнамасы, кеңесімен",
      "awaiting-hold-ending": "Төлем күтілуде: баға тағы 4 мин сақталады",
      seen: "Төлем табылды, әзірге 0/1 растау",
      partial: "Жартылай төленді: қалғанын төлеу керек",
      "youre-in": "Қосылдыңыз: қақпа ашылады",
      "youre-in-start": "Нұсқаулықтан кейін қосылдыңыз: соңғы кеңес пен түсіндірме",
      "youre-in-return": "Бет қайта жүктелгеннен кейін қосылдыңыз, құрылғы жадынан",
      "renewed-from-grace": "Қосымша мерзімде ұзартылды: қақпа қайта ашылады",
      active: "Белсенді, кейінгі кіру",
      "active-renew-tray": "Белсенді, ұзарту терезесі ашық",
      grace: "Қосымша мерзім: мерзімі бітті, қолжетімділік тағы бірнеше күн сақталады",
      expired: "Мерзімі өтті: ұзартуға болады",
      lifetime: "Мерзімсіз рұқсатнама, аяқталу күні жоқ",
      "forget-confirm": "Мерзімі өтті, «Деректерімді жою» терезесі ашық",
      "forget-confirm-partial": "Жартылай төленді, ескертуі бар жою терезесі",
      "forget-refused": "Белсенді: деректерді әзірге жоюға болмайды",
      deleted: "Деректер жойылғаннан кейін: дайын",
      offline: "Төлем күтілуде, байланыс үзілді",
      "demo-awaiting": "Демо режимі: төлемді симуляциялау, содан кейін қақпа ашылады",
      "forget-telegram": "Мерзімі өткен, Telegram-ға байланған: ботта жоюға болады",
      transparent: "Белсенді, ашық мекенжайдан төленген",
      "renew-paused": "Енді сатылмайтын тарифті ұзарту",
    },
    deal: {
      "bot-step-offered-creator": "Ұсынылды, мәмілені ашқан тарап: екінші тарапты күтуде",
      "bot-step-offered-other": "Ұсынылды, екінші тарап: ботта қабылдау",
      "pay-buyer": "Төлем күтілуде: сатып алушы Kepil-ге төлейді",
      "seen-buyer": "Төлем табылды, сатып алушы, қызмет: 1 растау",
      "seen-buyer-channel": "Төлем табылды, сатып алушы, арна сатылымы: 3 растау",
      "partial-buyer": "Жартылай төленді, сатып алушы: бағаның жартысы келді",
      "wait-seller": "Төлем күтілуде, сатушы тұрғысынан",
      "seen-seller-channel": "Төлем табылды, сатушы, арна сатылымы: әзірге ештеңе бермеңіз",
      "held-buyer-service": "Ақша Kepil-де, сатып алушы, қызмет",
      "bot-step-deliver": "Ақша Kepil-де, сатушы: тапсырғанын ботта белгілеу",
      "handover-seller": "Ақша Kepil-де, сатушы: арнаны тапсырудың төрт қадамы",
      "handover-buyer": "Ақша Kepil-де, сатып алушы: бот нені тексереді",
      "bot-step-verdict": "Тапсырылды, сатып алушы: ботта растау немесе мәселе туралы хабарлау",
      "delivered-buyer-last-hours": "Тапсырылды, сатып алушы: 90 мин кейін Kepil сатушыға өзі төлейді",
      "delivered-seller": "Тапсырылды, сатушы: сатып алушыны күтуде",
      "disputed-buyer": "Мәселе бар, сатып алушы тұрғысынан",
      "disputed-seller": "Мәселе бар, сатушы тұрғысынан",
      "disputed-channel-bot": "Мәселені бот белгіледі: сатушы әлі де әкімші",
      received: "Алынды: Kepil 10 растаудан кейін төлейді",
      "releasing-sent": "Аударылуда: төлем жіберілді, транзакция ID бар",
      "payout-failed": "Төлем кешікті: операторды күтуде",
      "refunding-buyer": "Қайтарылуда, сатып алушы: қайтарым жолда",
      "released-seller": "Аударылды, сатушы: сейф ашылады, содан кейін түбіртек",
      "released-buyer": "Аударылды, сатып алушы тұрғысынан",
      "refunded-buyer": "Қайтарылды, сатып алушы: ақша қайтты",
      cancelled: "Тоқтатылды: бас тартылды немесе уақытында қабылданбады",
      expired: "Мерзімі өтті: уақытында төленбеді",
      "demo-offered-other": "Демо режимі: бетте қабылдау немесе бас тарту",
      "demo-verdict": "Демо режимі: бетте растау немесе мәселе туралы хабарлау",
      "held-return": "Қайта жүктелгеннен кейін ақша Kepil-де: сейф құрылғы жадынан ойнайды",
    },
    join: {
      monthly: `Айлық тариф: 30 күнге ${KZT_2000}`,
      practice: `Нұсқаулықтағы жаттығу тарифі: 1 күнге ${KZT_100}`,
      lifetime: "Мерзімсіз тариф, бір рет төленеді",
      "error-429": "Бір мезетте тым көп рұқсатнама: батырма астындағы қате",
      "plan-404": "Тариф сілтемесі жұмыс істемейді",
    },
    states: {
      "404-page": "Бет табылмады",
      "404-pass": "Рұқсатнама сілтемесі жұмыс істемейді",
      "404-deal": "Мәміле сілтемесі жұмыс істемейді",
      "404-plan": "Тариф сілтемесі жұмыс істемейді",
      error: "Бұл бетте бір нәрсе бұзылды",
      "load-error": "Жүктелмеді: соңғы дұрыс деректер күңгірт күйде қалады",
    },
    skeleton: {
      pass: "Рұқсатнама беті жүктелуде",
      deal: "Мәміле беті жүктелуде",
      join: "Тариф беті жүктелуде",
      overview: "Кабинет шолуы жүктелуде",
      ledger: "Тізілім жүктелуде",
      deals: "Мәмілелер тізімі жүктелуде",
      esep: "Esep жүктелуде",
    },
    kit: {
      status: "Күй белгілері, реңктер және уақыт сөздері",
      money: "Сомалар, мекенжайлар, QR және баға ұстау",
      live: "Желіні бақылау, растаулар, сандар, уақыт және транзакция ID",
      trays: "Терезелер, батырмалар, бос күйлер және «кім нені көреді»",
      pay: "Төлем панелі, төлем картасы және қосымша төлем картасы",
      "pass-cards": "Рұқсатнама карталары: төлем табылды, қосылдыңыз, мүше, қосымша мерзім, мерзімі өтті",
      "pass-info": "Төлемдер, рұқсатнама деректері және ұзарту терезесі",
      "pass-guide": "Кеңестер, түсіндірме және деректерді жою",
      records: "Түбіртектер және уақыт желісі",
      "deal-info": "Мәміле тақырыбы, шарттары және менің мекенжайым",
      "deal-bot": "Боттағы қадам және демо басқару",
      "deal-pay": "Мәміле төлемі және сатушының күтуі",
      "deal-held": "Карталар: ақша Kepil-де, тапсыру, тапсырылды, мәселе",
      "deal-final": "Төлем, қорытынды карталар және мәміле түбіртегі",
      "deal-timeline": "Мәміле уақыт желісі",
    },
    dash: {
      signin: "Кіру және үлгі деректер батырмасы",
      "signin-refused": "Кіру қабылданбады: токен қате",
      overview: "Алты айлық табыс өсуде, баптау: 4/5",
      "overview-empty": "Әзірге табыс жоқ",
      "overview-complete": "Баптау аяқталды: орнында қызмет күйі",
      plans: "Telegram және сайт сілтемелері бар тарифтер",
      "plan-tray": "Жаңа тариф терезесі",
      "plan-tray-errors": "Өрістер астында қателері бар жаңа тариф терезесі",
      ledger: "Үш күн: бір ескі бағам, бір симуляцияланған төлем",
      "ledger-sheet": "Тізілім жанында ашық түбіртек",
      "ledger-empty": "Айда төлем жоқ",
      "deals-needs-you": "Бір дау сіздің шешіміңізді күтеді",
      "deals-resolve-tray": "Дауды шешу терезесі",
    },
    esep: {
      "esep-ready": "Жобаға дайын: Esep нені көреді",
      "esep-steps": "Жоба жасалуда, 3/4 қадам",
      "esep-report": "Тізіліммен салыстырылған ЖИ жобасы",
      "esep-report-fallback": "ЖИ қолжетімсіз кездегі үлгі бойынша жоба",
      "esep-no-income": "Айда табыс жоқ: жоба жасауға ештеңе жоқ",
      print: "Бухгалтерге арналған басып шығару беті",
    },
  },
};

/** The preview label and the /styleguide/flow index, EN/RU/KK complete (preview.test.ts checks every key). */
export const previewCopy = defineDict<Copy>({ en, ru, kk });

/** The raw tables, for the completeness test. */
export const PREVIEW_COPY_TABLES = { en, ru, kk } as const;

/** The dictionary key of a preview's description: "fx.pass.awaiting". */
export const fxKey = (area: PreviewArea, name: string) => `fx.${area}.${name}` as const;
