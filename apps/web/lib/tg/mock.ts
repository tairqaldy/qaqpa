// Mock mode for the Mini App (.loop/web/miniapp-spec.md §5.2): /tg?mock=creator|subscriber|empty works in any
// build, never calls the server, and shows "Sample data". Two halves:
//   - the fixtures and a small in-memory API that answers like /api/tg/* (actions change the sample deals);
//   - createFakeWebApp(), a stand-in for Telegram.WebApp (version 8.0, platform "mock") whose header, bottom
//     bar and buttons are drawn in the page by components/tg/parts/fake-chrome.tsx.
// Loaded with import() from lib/tg/api.ts and lib/tg/use-telegram.tsx, so production bundles don't carry it.
// Addresses are the web fixtures' sample strings (lib/fixtures/deal.ts). The one real txid is the live Kepil payout
// of README §6 (lib/proof.ts).

import { SAMPLE_BUYER_ADDRESS, SAMPLE_SELLER_ADDRESS } from "@/lib/fixtures/deal";
import { PROOF } from "@/lib/proof";
import type { MockPersona } from "./api";
import { TgFailure } from "./api";
import type { TgBottomButton, TgBottomButtonParams, TgEvent, TgEventHandler, TgHeaderButton, TgScheme, TgWebApp } from "./bridge";
import { MOCK_NOW, type MockForce } from "./nav";
import { getMockPlanOverride } from "./setup";
import type {
  TgCreatorDTO,
  TgDealAction,
  TgDealDetailDTO,
  TgDealItem,
  TgLang,
  TgMeDTO,
  TgPassDetailDTO,
  TgPassItem,
} from "./types";

/** The fixed clock of every fixture (D9), defined in nav.ts so the app doesn't import the fixtures for it. */
export { MOCK_NOW };
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const DAY = 86_400_000;
const at = (days: number, hours = 0) => iso(MOCK_NOW + days * DAY + hours * 3_600_000);

export const MOCK_USERS: Record<MockPersona, { id: number; first_name: string; language_code: string }> = {
  creator: { id: 100001, first_name: "Dana", language_code: "en" },
  subscriber: { id: 100002, first_name: "Aru", language_code: "en" },
  empty: { id: 100003, first_name: "Timur", language_code: "en" },
  newcreator: { id: 100004, first_name: "Aigerim", language_code: "en" },
  busy: { id: 100005, first_name: "Erlan", language_code: "en" },
};

const BOT = { username: "atd_zcash_bot", url: "https://t.me/atd_zcash_bot" };
const LINKS = { esep: "/esep", howItWorks: "/how-it-works", privacy: "/privacy" };
const SAMPLE_START = "https://t.me/atd_zcash_bot?start=sample";

// ---------- passes (subscriber)

const INSIDER = { title: "Insider KZ", price: { tiyn: "200000", kzt: "2000.00" }, periodDays: 30, graceDays: 2, maxPeriods: 12 };
const FOREVER = { title: "Forever", price: { tiyn: "1500000", kzt: "15000.00" }, periodDays: null, graceDays: 0, maxPeriods: 1 };

function subscriberPasses(): TgPassDetailDTO[] {
  return [
    {
      number: 1042,
      status: "active",
      planTitle: INSIDER.title,
      lifetime: false,
      expiresAt: at(12),
      graceEndsAt: null,
      updatedAt: at(-18),
      testnet: true,
      demo: false,
      plan: INSIDER,
      partial: null,
      payments: [
        { at: at(-48, -2), zec: "0.00632766", kzt: "2000.00", confirmations: 412, simulated: false },
        { at: at(-18, 3), zec: "0.00641309", kzt: "2000.00", confirmations: 97, simulated: false, transparent: true },
      ],
      pageUrl: "/p/demo-active",
      channelUrl: SAMPLE_START,
      forget: { allowed: false, reason: "access" },
    },
    {
      number: 1057,
      status: "partial",
      planTitle: INSIDER.title,
      lifetime: false,
      expiresAt: null,
      graceEndsAt: null,
      updatedAt: at(0, -2),
      testnet: true,
      demo: false,
      plan: INSIDER,
      partial: { paidKzt: "1200.00", priceKzt: "2000.00" },
      payments: [{ at: at(0, -2), zec: "0.0038", kzt: "1200.00", confirmations: 3, simulated: false }],
      pageUrl: "/p/demo-partial",
      channelUrl: null,
      forget: { allowed: true, reason: null },
    },
    {
      number: 1061,
      status: "awaiting",
      planTitle: FOREVER.title,
      lifetime: true,
      expiresAt: null,
      graceEndsAt: null,
      updatedAt: at(0, -1),
      testnet: true,
      demo: false,
      plan: FOREVER,
      partial: null,
      payments: [],
      pageUrl: "/p/demo-awaiting",
      channelUrl: null,
      forget: { allowed: true, reason: null },
    },
  ];
}

// ---------- deals

type Side = TgDealDetailDTO;

const SERVICE_LOGO = "Logo for @demo_channel: 3 options, SVG and PNG, one round of edits";
const CHANNEL_DEMO = "Channel @demo_channel with its username; ownership moves to the buyer";
const SPONSORED = "Two sponsored posts in @almaty_eats, 18 and 21 Dec";
const FILES_NOTE = "Files sent in the bot chat";
const DEMO_ASSET = { ref: "@demo_channel", title: "Demo Channel", members: 1240, ownerIsSeller: true, botIsAdmin: true };

/**
 * The sample's own words in RU and KK: deal titles, the seller's note, the channel's and a plan's title. The store
 * keeps English; every answer is translated on the way out (sampleText), so text typed into the sample stays as typed.
 */
const SAMPLE_TEXT: Record<string, Record<Exclude<TgLang, "en">, string>> = {
  [SERVICE_LOGO]: {
    ru: "Логотип для @demo_channel: 3 варианта, SVG и PNG, один раунд правок",
    // KK: proofread
    kk: "Логотип: @demo_channel үшін, 3 нұсқа, SVG және PNG, бір рет түзету",
  },
  [CHANNEL_DEMO]: {
    ru: "Канал @demo_channel вместе с юзернеймом; владение переходит к покупателю",
    // KK: proofread
    kk: "Арна: @demo_channel, пайдаланушы атымен бірге; иелік сатып алушыға өтеді",
  },
  [SPONSORED]: {
    ru: "Два рекламных поста в @almaty_eats, 18 и 21 декабря",
    // KK: proofread
    kk: "@almaty_eats арнасында екі жарнамалық жазба, 18 және 21 желтоқсан",
  },
  [FILES_NOTE]: {
    ru: "Файлы отправлены в чат с ботом",
    // KK: proofread
    kk: "Файлдар бот чатына жіберілді",
  },
  "Demo Channel": {
    ru: "Демо-канал",
    // KK: proofread
    kk: "Демо арна",
  },
  Forever: {
    ru: "Навсегда",
    // KK: proofread
    kk: "Мәңгілік",
  },
};

/** A sample string in `lang`; anything else (a name, text typed into the sample) as it is. */
export function sampleText(text: string, lang: TgLang): string;
export function sampleText(text: string | null, lang: TgLang): string | null;
export function sampleText(text: string | null, lang: TgLang): string | null {
  if (text === null || lang === "en") return text;
  return SAMPLE_TEXT[text]?.[lang] ?? text;
}

function localPass(p: TgPassDetailDTO, lang: TgLang): TgPassDetailDTO {
  return { ...p, planTitle: sampleText(p.planTitle, lang), plan: { ...p.plan, title: sampleText(p.plan.title, lang) } };
}

function localDeal(d: TgDealDetailDTO, lang: TgLang): TgDealDetailDTO {
  if (lang === "en") return d;
  return {
    ...d,
    terms: { ...d.terms, what: sampleText(d.terms.what, lang) },
    asset: d.asset ? { ...d.asset, title: sampleText(d.asset.title, lang) } : d.asset,
    timeline: d.timeline.map((e) => (e.note ? { ...e, note: sampleText(e.note, lang) } : e)),
  };
}

function base(id: number, role: "buyer" | "seller", status: Side["status"], kind: "service" | "tg_channel"): Side {
  const channel = kind === "tg_channel";
  return {
    testnet: true,
    demo: false,
    id,
    role,
    status,
    terms: {
      kind,
      assetRef: channel ? "@demo_channel" : null,
      what: channel ? CHANNEL_DEMO : SERVICE_LOGO,
      deliverBy: at(1, -2),
      acceptance: channel ? "bot_owner_check" : "buyer_confirms",
      lang: "en",
    },
    asset: channel ? DEMO_ASSET : null,
    price: { zat: "3000000", zec: "0.03", kztInfo: "9482.19" },
    fee: { zat: "30000", zec: "0.0003" },
    sellerGets: { zat: "2970000", zec: "0.0297" },
    funded: { zat: "0", zec: "0" },
    payBy: null,
    acceptBy: null,
    myAddress: role === "seller" ? SAMPLE_SELLER_ADDRESS : SAMPLE_BUYER_ADDRESS,
    payout: null,
    timeline: [{ at: at(-1, 4), type: "offered" }],
    spendableInBlocks: null,
    awaitingYourPayment: false,
    actions: [],
    pageUrl: `/d/demo-${role}`,
    botUrl: SAMPLE_START,
  };
}

const FUNDED = { zat: "3000000", zec: "0.03" };

function subscriberDeals(): Side[] {
  const delivered: Side = {
    ...base(8, "buyer", "delivered", "service"),
    funded: FUNDED,
    acceptBy: at(1, -2),
    timeline: [
      { at: at(-1, 4), type: "offered" },
      { at: at(-1, 4.1), type: "accepted" },
      { at: at(-1, 4.2), type: "payment_seen" },
      { at: at(-1, 4.4), type: "funded" },
      { at: at(0, -3.3), type: "delivered", note: FILES_NOTE },
    ],
    actions: [
      { id: "received", via: "api" },
      { id: "problem", via: "api" },
    ],
    pageUrl: "/d/demo-buyer-delivered",
  };
  const awaiting: Side = {
    ...base(9, "buyer", "awaiting_payment", "tg_channel"),
    price: { zat: "5000000", zec: "0.05", kztInfo: "15803.65" },
    fee: { zat: "50000", zec: "0.0005" },
    sellerGets: { zat: "4950000", zec: "0.0495" },
    payBy: at(0, 6),
    timeline: [
      { at: at(0, -1), type: "offered" },
      { at: at(0, -0.8), type: "accepted" },
    ],
    awaitingYourPayment: true,
    actions: [{ id: "pay", via: "web" }],
    pageUrl: "/d/demo-buyer-awaiting-payment",
  };
  const offered: Side = {
    ...base(10, "buyer", "offered", "service"),
    terms: {
      kind: "service",
      assetRef: null,
      what: SPONSORED,
      deliverBy: at(2),
      acceptance: "buyer_confirms",
      lang: "en",
    },
    price: { zat: "2000000", zec: "0.02", kztInfo: "6321.46" },
    fee: { zat: "20000", zec: "0.0002" },
    sellerGets: { zat: "1980000", zec: "0.0198" },
    timeline: [{ at: at(0, -0.5), type: "offered" }],
    actions: [
      { id: "accept", via: "bot" },
      { id: "decline", via: "api" },
    ],
  };
  return [offered, awaiting, delivered];
}

function creatorDeals(): Side[] {
  const working: Side = {
    ...base(7, "seller", "in_progress", "service"),
    funded: FUNDED,
    spendableInBlocks: 4,
    timeline: [
      { at: at(-2, 1), type: "offered" },
      { at: at(-2, 1.2), type: "accepted" },
      { at: at(-2, 1.5), type: "payment_seen" },
      { at: at(-2, 1.7), type: "funded" },
    ],
    actions: [{ id: "delivered", via: "api" }],
    pageUrl: "/d/demo-seller-funded",
  };
  const released: Side = {
    ...base(5, "seller", "released", "tg_channel"),
    price: { zat: "2000000", zec: "0.02", kztInfo: "6321.46" },
    fee: { zat: "20000", zec: "0.0002" },
    sellerGets: { zat: "1980000", zec: "0.0198" },
    funded: { zat: "2000000", zec: "0.02" },
    payout: { kind: "release", status: "confirmed", zec: PROOF.kepil.payoutZec, txid: PROOF.kepil.txid },
    timeline: [
      { at: at(-3, 2), type: "offered" },
      { at: at(-3, 2.2), type: "accepted" },
      { at: at(-3, 2.5), type: "payment_seen" },
      { at: at(-3, 2.7), type: "funded" },
      { at: at(-3, 4), type: "owner_checked" },
      { at: at(-3, 4.1), type: "release_sent", txid: PROOF.kepil.txid },
      { at: at(-3, 4.4), type: "released" },
    ],
    pageUrl: "/d/demo-seller-released",
  };
  return [working, released];
}

/** The sample plan the website tour can reprice (?price=&period=, mock mode only: lib/tg/setup.ts). */
function withPlanOverride<P extends TgCreatorDTO["plans"][number]>(p: P): P {
  const o = getMockPlanOverride();
  if (!o) return p;
  const kzt = o.priceKzt ?? Number(p.price.kzt);
  const periodDays = o.period === undefined ? p.periodDays : o.period === "lifetime" ? null : 30;
  return {
    ...p,
    price: { tiyn: String(kzt * 100), kzt: kzt.toFixed(2) },
    periodDays,
    graceDays: periodDays === null ? 0 : p.graceDays || 2,
    maxPeriods: periodDays === null ? 1 : p.maxPeriods > 1 ? p.maxPeriods : 12,
  };
}

/** A channel that is connected with its first plan but nobody has paid yet. */
/** The sample rate the creator fixtures use: 2 000 ₸ = 0.00641309 ZEC. */
const SAMPLE_KZT_PER_ZEC = 2000 / 0.00641309;

function newCreatorView(): TgCreatorDTO {
  const zero = { zat: "0", zec: "0", tiyn: "0", kzt: "0.00" };
  const plan = withPlanOverride({ slug: "insider", title: "Insider KZ", price: { tiyn: "200000", kzt: "2000.00" }, periodDays: 30, graceDays: 2, maxPeriods: 12, joinUrl: "https://t.me/+practicePreview", members: 0 });
  // After "Play a payment" on /creators: the first subscriber has paid this plan's price, seen at 1 confirmation.
  const paid = getMockPlanOverride()?.paid === true;
  const kzt = Number(plan.price.kzt);
  const zat = Math.round((kzt / SAMPLE_KZT_PER_ZEC) * 1e8);
  const zec = (zat / 1e8).toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
  const first = { zat: String(zat), zec, tiyn: String(Math.round(kzt * 100)), kzt: kzt.toFixed(2) };
  return {
    testnet: true,
    demo: false,
    month: "2026-12",
    activeMembers: paid ? 1 : 0,
    newMembers: paid ? 1 : 0,
    renewals: 0,
    revenue: paid ? first : zero,
    dealFees: zero,
    recent: paid ? [{ at: at(0), plan: plan.title, passNumber: 1001, zec, kzt: first.kzt, confirmations: 1, simulated: false, transparentFunded: false }] : [],
    plans: [paid ? { ...plan, members: 1 } : plan],
    dashboardUrl: "/dashboard",
  };
}

function creatorView(): TgCreatorDTO {
  const v = creatorViewBase();
  return { ...v, plans: v.plans.map(withPlanOverride) };
}

function creatorViewBase(): TgCreatorDTO {
  return {
    testnet: true,
    demo: false,
    month: "2026-12",
    activeMembers: 14,
    newMembers: 5,
    renewals: 9,
    revenue: { zat: "41230000", zec: "0.4123", tiyn: "13040000", kzt: "130400.00" },
    dealFees: { zat: "60000", zec: "0.0006", tiyn: "18960", kzt: "189.60" },
    recent: [
      { at: at(0, -1.5), plan: "Insider KZ", passNumber: 1066, zec: "0.00641309", kzt: "2000.00", confirmations: 0, simulated: false, transparentFunded: false },
      { at: at(0, -5), plan: "Insider KZ", passNumber: 1042, zec: "0.00641309", kzt: "2000.00", confirmations: 11, simulated: false, transparentFunded: true },
      { at: at(-1, -2), plan: "Forever", passNumber: 1039, zec: "0.0474", kzt: "15000.00", confirmations: 160, simulated: false, transparentFunded: false },
      { at: at(-2, 3), plan: "Insider KZ", passNumber: 1031, zec: "0.00638", kzt: "2000.00", confirmations: 410, simulated: false, transparentFunded: false },
      { at: at(-4, -6), plan: "Insider KZ", passNumber: 1027, zec: "0.0063", kzt: "2000.00", confirmations: 900, simulated: false, transparentFunded: null },
      { at: at(-6, 2), plan: "Insider KZ", passNumber: 1019, zec: "0.0063", kzt: "2000.00", confirmations: 1300, simulated: false, transparentFunded: false },
    ],
    plans: [
      { slug: "insider", title: "Insider KZ", price: { tiyn: "200000", kzt: "2000.00" }, periodDays: 30, graceDays: 2, maxPeriods: 12, joinUrl: "https://t.me/+practicePreview", members: 12 },
      { slug: "forever", title: "Forever", price: { tiyn: "1500000", kzt: "15000.00" }, periodDays: null, graceDays: 0, maxPeriods: 1, joinUrl: null, members: 2 },
    ],
    dashboardUrl: "/dashboard",
  };
}

// ---------- a busy account (?mock=busy): enough passes and deals that the lists turn into pages you swipe

function busyPasses(): TgPassDetailDTO[] {
  const own = subscriberPasses();
  const extra = Array.from({ length: 6 }, (_, i) => {
    const p = clone(own[0]!);
    p.number = 1070 + i;
    p.expiresAt = at(5 + i * 4);
    return p;
  });
  return [...own, ...extra];
}

function busyDeals(): Side[] {
  const own = [...subscriberDeals(), ...creatorDeals()];
  const extra = Array.from({ length: 9 }, (_, i) => {
    const d = clone(own[i % own.length]!);
    d.id = 11 + i;
    d.pageUrl = `/d/demo-busy-${d.id}`;
    return d;
  });
  return [...own, ...extra];
}

// ---------- the in-memory API, one store per persona (actions change it until the page reloads)

interface Store {
  passes: TgPassDetailDTO[];
  deals: Side[];
  /** Sample payments started from the Mini App: pass number → when the payment was "seen". */
  paidAt: Map<number, number>;
}

/** How long a sample payment waits for its "confirmation": 2 or 3 polls, so the screen shows the turn. */
const SAMPLE_CONFIRM_MS = 7000;
/** What the rest of a sample pass costs, roughly at the fixtures' rate (≈ 316 000 ₸ per ZEC). */
const SAMPLE_REST_ZEC: Record<number, string> = { 1057: "0.00253", 1061: "0.04746" };

const stores = new Map<MockPersona, Store>();

function store(persona: MockPersona): Store {
  let s = stores.get(persona);
  if (!s) {
    s = {
      passes: persona === "subscriber" ? subscriberPasses() : persona === "busy" ? busyPasses() : [],
      deals: persona === "subscriber" ? subscriberDeals() : persona === "creator" ? creatorDeals() : persona === "busy" ? busyDeals() : [],
      paidAt: new Map(),
    };
    stores.set(persona, s);
  }
  return s;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const notFound = () => new TgFailure("not_found", "Not found", 404);
const notYours = () => new TgFailure("conflict", "This step is not yours now", 409);

function passItem(p: TgPassDetailDTO): TgPassItem {
  return {
    number: p.number,
    status: p.status,
    planTitle: p.planTitle,
    lifetime: p.lifetime,
    expiresAt: p.expiresAt,
    graceEndsAt: p.graceEndsAt,
    updatedAt: p.updatedAt,
  };
}

function dealItem(d: Side): TgDealItem {
  return {
    id: d.id,
    role: d.role,
    status: d.status,
    kind: d.terms.kind,
    what: d.terms.what,
    price: { zat: d.price.zat, zec: d.price.zec },
    deliverBy: d.terms.deliverBy,
    needsYou: d.actions.some((a) => a.id !== "decline"),
    updatedAt: d.timeline[d.timeline.length - 1]?.at ?? d.terms.deliverBy,
  };
}

const OPEN: ReadonlySet<Side["status"]> = new Set(["offered", "awaiting_payment", "funded", "awaiting_transfer", "in_progress", "delivered", "disputed", "releasing", "refunding"]);

export function mockApi(persona: MockPersona, lang: TgLang = "en") {
  const s = store(persona);
  const deal = (id: number) => s.deals.find((d) => d.id === id) ?? null;
  const act = (id: number, action: TgDealAction["id"], change: (d: Side) => void): TgDealDetailDTO => {
    const d = deal(id);
    if (!d) throw notFound();
    if (!d.actions.some((a) => a.id === action && a.via === "api")) throw notYours();
    change(d);
    return localDeal(clone(d), lang);
  };
  const now = () => iso(Math.max(Date.now(), MOCK_NOW));
  // A sample payment turns "seen" into "active" (or lifetime access) once SAMPLE_CONFIRM_MS has passed.
  const advance = () => {
    for (const p of s.passes) {
      const paid = s.paidAt.get(p.number);
      if (p.status !== "seen" || paid === undefined || Date.now() - paid < SAMPLE_CONFIRM_MS) continue;
      p.status = "active";
      p.partial = null;
      p.expiresAt = p.lifetime ? null : at(30);
      p.updatedAt = now();
      p.channelUrl = SAMPLE_START;
      p.forget = { allowed: false, reason: p.lifetime ? "lifetime" : "access" };
      for (const pay of p.payments) pay.confirmations = Math.max(1, pay.confirmations);
    }
  };
  return {
    me(): TgMeDTO {
      const u = MOCK_USERS[persona];
      return {
        user: { id: String(u.id), firstName: u.first_name, lang: "en" },
        isCreator: persona === "creator" || persona === "newcreator",
        counts: {
          passes: s.passes.length,
          activePasses: s.passes.filter((p) => p.status === "active" || p.status === "grace").length,
          deals: s.deals.length,
          openDeals: s.deals.filter((d) => OPEN.has(d.status)).length,
        },
        bot: BOT,
        links: LINKS,
        testnet: true,
        demo: false,
      };
    },
    passes: (): TgPassItem[] => {
      advance();
      return s.passes.map((p) => passItem(localPass(p, lang)));
    },
    pass(n: number): TgPassDetailDTO {
      advance();
      const p = s.passes.find((x) => x.number === n);
      if (!p) throw notFound();
      return localPass(clone(p), lang);
    },
    forget(n: number): void {
      const i = s.passes.findIndex((x) => x.number === n);
      if (i < 0) throw notFound();
      const p = s.passes[i];
      if (!p.forget.allowed) throw new TgFailure("conflict", "This pass still gives access", 409);
      s.passes.splice(i, 1);
    },
    deals: (): TgDealItem[] =>
      [...s.deals].sort((a, b) => b.id - a.id).map((d) => ({ ...dealItem(d), what: sampleText(d.terms.what, lang) })),
    deal(id: number): TgDealDetailDTO {
      const d = deal(id);
      if (!d) throw notFound();
      return localDeal(clone(d), lang);
    },
    delivered: (id: number, note?: string) =>
      act(id, "delivered", (d) => {
        d.status = "delivered";
        d.acceptBy = at(1, 9);
        d.timeline.push({ at: now(), type: "delivered", ...(note?.trim() ? { note: note.trim().slice(0, 200) } : {}) });
        d.actions = [];
      }),
    received: (id: number) =>
      act(id, "received", (d) => {
        d.status = "verified";
        d.timeline.push({ at: now(), type: "buyer_accepted" });
        d.actions = [];
      }),
    problem: (id: number, text?: string) =>
      act(id, "problem", (d) => {
        d.status = "disputed";
        d.timeline.push({ at: now(), type: "disputed", ...(text?.trim() ? { note: text.trim().slice(0, 1000) } : {}) });
        d.actions = [];
      }),
    decline: (id: number) =>
      act(id, "decline", (d) => {
        d.status = "cancelled";
        d.timeline.push({ at: now(), type: "cancelled" });
        d.actions = [];
      }),
    /** Mock only: "Pay on the web" in the sample pays the rest, so the pass turns seen, then active. */
    simulatePay(n: number): void {
      const p = s.passes.find((x) => x.number === n);
      if (!p || (p.status !== "awaiting" && p.status !== "partial")) return;
      p.status = "seen";
      p.updatedAt = now();
      p.payments.push({ at: now(), zec: SAMPLE_REST_ZEC[n] ?? "0.0063", kzt: p.partial ? "800.00" : p.plan.price.kzt, confirmations: 0, simulated: false });
      p.forget = { allowed: false, reason: "confirming" };
      s.paidAt.set(n, Date.now());
    },
    creator(): TgCreatorDTO {
      if (persona !== "creator" && persona !== "newcreator") throw new TgFailure("forbidden", "Only the creator of this Qaqpa sees this", 403);
      const v = persona === "newcreator" ? newCreatorView() : creatorView();
      return {
        ...v,
        recent: v.recent.map((r) => ({ ...r, plan: sampleText(r.plan, lang) })),
        plans: v.plans.map((p) => ({ ...p, title: sampleText(p.title, lang) })),
      };
    },
  };
}

const LATENCY_MS = 260;

/**
 * Answers one mock call: after a short delay (so skeletons show), or the forced state of ?screen=:
 * loading never resolves, error is a 503, expired a 401 `expired`, a bad sign-in a 401 `invalid`.
 */
export function answer<T>(persona: MockPersona, force: MockForce | null, fn: () => T | Promise<T>): Promise<T> {
  void persona;
  if (force === "loading") return new Promise<T>(() => {});
  return new Promise<T>((resolve, reject) => {
    setTimeout(() => {
      try {
        if (force === "error") throw new TgFailure("unavailable", "Request failed (503).", 503);
        if (force === "expired") throw new TgFailure("unauthorized", "Sign-in expired", 401, "expired");
        if (force === "badSignIn" || force === "outside") throw new TgFailure("unauthorized", "Bad sign-in", 401, "invalid");
        Promise.resolve(fn()).then(resolve, reject);
      } catch (e) {
        reject(e);
      }
    }, LATENCY_MS);
  });
}

// ---------- the fake Telegram.WebApp

export interface FakeButtonState {
  text: string;
  color: string | null;
  textColor: string | null;
  visible: boolean;
  active: boolean;
  progress: boolean;
  position: "left" | "right" | "top" | "bottom";
}

export interface FakeChromeState {
  headerColor: string | null;
  backgroundColor: string | null;
  bottomBarColor: string | null;
  main: FakeButtonState;
  secondary: FakeButtonState;
  back: boolean;
  settings: boolean;
  closingConfirmation: boolean;
  /** The last haptic, for the chrome's debug dot: "impact:light", "notification:success" … */
  haptic: { kind: string; at: number } | null;
  expanded: boolean;
  ready: boolean;
  /** showConfirm's window, drawn by the fake chrome until OK or Cancel. */
  confirm: { message: string } | null;
  verticalSwipes: boolean;
}

export interface FakeWebApp extends TgWebApp {
  subscribe(listener: () => void): () => void;
  getState(): FakeChromeState;
  /** Taps a fake button: runs its handlers as Telegram would. */
  press(which: "main" | "secondary" | "back" | "settings"): void;
  /** Switches the fake's colour scheme and fires themeChanged. */
  setScheme(scheme: TgScheme): void;
  /** Answers the open showConfirm window (OK = true). */
  answerConfirm(ok: boolean): void;
}

export interface FakeOptions {
  persona: MockPersona;
  scheme: TgScheme;
  startParam?: string | null;
  /** Telegram links and web links: the page decides (a toast in frames, a new tab otherwise). */
  onLink?: (kind: "web" | "telegram", url: string) => void;
  /** Frames make no sound and no buzz. */
  haptics?: boolean;
  /** close(): there is no Telegram to close, so the page says what would happen. */
  onClose?: () => void;
}

function makeBottomButton(state: () => FakeButtonState, set: (patch: Partial<FakeButtonState>) => void, handlers: Set<() => void>): TgBottomButton {
  const b: TgBottomButton = {
    get text() {
      return state().text;
    },
    get isVisible() {
      return state().visible;
    },
    get isActive() {
      return state().active;
    },
    get isProgressVisible() {
      return state().progress;
    },
    setText: (text) => set({ text }),
    onClick: (cb) => handlers.add(cb),
    offClick: (cb) => handlers.delete(cb),
    show: () => set({ visible: true }),
    hide: () => set({ visible: false }),
    enable: () => set({ active: true }),
    disable: () => set({ active: false }),
    showProgress: () => set({ progress: true }),
    hideProgress: () => set({ progress: false }),
    setParams: (p: TgBottomButtonParams) =>
      set({
        ...(p.text !== undefined ? { text: p.text } : {}),
        ...(p.color !== undefined ? { color: p.color } : {}),
        ...(p.text_color !== undefined ? { textColor: p.text_color } : {}),
        ...(p.is_active !== undefined ? { active: p.is_active } : {}),
        ...(p.is_visible !== undefined ? { visible: p.is_visible } : {}),
        ...(p.position !== undefined ? { position: p.position } : {}),
      }),
  };
  return b;
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

const FAKE_VERSION = "8.0";
const blankButton = (position: FakeButtonState["position"] = "bottom"): FakeButtonState => ({
  text: "",
  color: null,
  textColor: null,
  visible: false,
  active: true,
  progress: false,
  position,
});

export function createFakeWebApp(o: FakeOptions): FakeWebApp {
  const user = MOCK_USERS[o.persona];
  let state: FakeChromeState = {
    headerColor: null,
    backgroundColor: null,
    bottomBarColor: null,
    main: blankButton(),
    secondary: blankButton("top"),
    back: false,
    settings: false,
    closingConfirmation: false,
    haptic: null,
    expanded: false,
    ready: false,
    confirm: null,
    verticalSwipes: true,
  };
  let scheme = o.scheme;
  const listeners = new Set<() => void>();
  const events = new Map<TgEvent, Set<TgEventHandler>>();
  let confirmCallback: ((ok: boolean) => void) | null = null;
  const mainHandlers = new Set<() => void>();
  const secondaryHandlers = new Set<() => void>();
  const backHandlers = new Set<() => void>();
  const settingsHandlers = new Set<() => void>();

  const emit = () => listeners.forEach((l) => l());
  const patch = (p: Partial<FakeChromeState>) => {
    state = { ...state, ...p };
    emit();
  };
  const fire = (event: TgEvent) => events.get(event)?.forEach((cb) => cb());
  const haptic = (kind: string) => {
    if (o.haptics === false) return;
    patch({ haptic: { kind, at: Date.now() } });
  };
  const headerButton = (key: "back" | "settings", handlers: Set<() => void>): TgHeaderButton => ({
    get isVisible() {
      return state[key];
    },
    onClick: (cb) => handlers.add(cb),
    offClick: (cb) => handlers.delete(cb),
    show: () => patch({ [key]: true } as Partial<FakeChromeState>),
    hide: () => patch({ [key]: false } as Partial<FakeChromeState>),
  });

  const app: FakeWebApp = {
    initData: "",
    initDataUnsafe: {
      user: { id: user.id, first_name: user.first_name, language_code: user.language_code },
      ...(o.startParam ? { start_param: o.startParam } : {}),
    },
    version: FAKE_VERSION,
    platform: "mock",
    get colorScheme() {
      return scheme;
    },
    themeParams: {},
    get isExpanded() {
      return state.expanded;
    },
    viewportHeight: 0,
    viewportStableHeight: 0,
    safeAreaInset: { top: 0, bottom: 0, left: 0, right: 0 },
    contentSafeAreaInset: { top: 0, bottom: 0, left: 0, right: 0 },
    isVersionAtLeast: (v) => compareVersions(FAKE_VERSION, v) >= 0,
    ready: () => patch({ ready: true }),
    expand: () => patch({ expanded: true }),
    close: () => o.onClose?.(),
    showConfirm: (message, callback) => {
      confirmCallback = callback ?? null;
      patch({ confirm: { message } });
    },
    disableVerticalSwipes: () => patch({ verticalSwipes: false }),
    get isVerticalSwipesEnabled() {
      return state.verticalSwipes;
    },
    setHeaderColor: (c) => patch({ headerColor: c }),
    setBackgroundColor: (c) => patch({ backgroundColor: c }),
    setBottomBarColor: (c) => patch({ bottomBarColor: c }),
    enableClosingConfirmation: () => patch({ closingConfirmation: true }),
    disableClosingConfirmation: () => patch({ closingConfirmation: false }),
    openLink: (url) => o.onLink?.("web", url),
    openTelegramLink: (url) => o.onLink?.("telegram", url),
    onEvent: (event, cb) => {
      let set = events.get(event);
      if (!set) events.set(event, (set = new Set()));
      set.add(cb);
    },
    offEvent: (event, cb) => events.get(event)?.delete(cb),
    MainButton: makeBottomButton(
      () => state.main,
      (p) => patch({ main: { ...state.main, ...p } }),
      mainHandlers,
    ),
    SecondaryButton: makeBottomButton(
      () => state.secondary,
      (p) => patch({ secondary: { ...state.secondary, ...p } }),
      secondaryHandlers,
    ),
    BackButton: headerButton("back", backHandlers),
    SettingsButton: headerButton("settings", settingsHandlers),
    HapticFeedback: {
      impactOccurred: (style) => haptic(`impact:${style}`),
      notificationOccurred: (type) => haptic(`notification:${type}`),
      selectionChanged: () => haptic("selection"),
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getState: () => state,
    press(which) {
      if (which === "main") {
        if (!state.main.visible || !state.main.active || state.main.progress) return;
        mainHandlers.forEach((cb) => cb());
        fire("mainButtonClicked");
      } else if (which === "secondary") {
        if (!state.secondary.visible || !state.secondary.active || state.secondary.progress) return;
        secondaryHandlers.forEach((cb) => cb());
      } else if (which === "back") {
        if (!state.back) return;
        backHandlers.forEach((cb) => cb());
        fire("backButtonClicked");
      } else {
        if (!state.settings) return;
        settingsHandlers.forEach((cb) => cb());
        fire("settingsButtonClicked");
      }
    },
    answerConfirm(ok) {
      if (!state.confirm) return;
      const cb = confirmCallback;
      confirmCallback = null;
      patch({ confirm: null });
      cb?.(ok);
    },
    setScheme(next) {
      if (next === scheme) return;
      scheme = next;
      fire("themeChanged");
      emit();
    },
  };
  return app;
}
