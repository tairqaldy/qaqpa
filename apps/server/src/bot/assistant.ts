// The assistant in the chat: what a person writes outside a running step goes to core/assistant.ts, and the tool the model
// chose opens one of the bot's own screens here. No tool moves money or deletes: those wait for a tap on the buttons shown.
// Nothing goes to the model before the person has read where it goes and tapped "Send" (askFirst). The last few turns are
// kept in this process's memory, not in the database (docs/privacy.md).
import { assistantAi } from "@qaqpa/core/openai";
import type { Ctx, TgButton } from "@qaqpa/core/ports";
import { askAssistant, redactForAi, type AssistantAction } from "@qaqpa/core/assistant";
import { AppError } from "@qaqpa/core/common";
import { secretKind } from "@qaqpa/core/seed-phrase";
import { dealDetail, dealSide, creatorTgId, passDetail } from "@qaqpa/core/miniapp";
import { almatyDate } from "@qaqpa/core/money";
import type { AiTurn } from "@qaqpa/core/overpay";
import { buildForm910, FORM_910_FIRST_YEAR, halfOf, type Form910 } from "@qaqpa/core/tax-form";
import { flagText, formatKztText } from "@qaqpa/core/tax-kz";
import { fmtDateTime, langFromCode, t, type Lang, type TextKey } from "@qaqpa/core/texts";
import { oneLine } from "./clean.ts";
import { handleEsepCommand } from "./report-flow.ts";

export interface AssistantInput { userId: string; chatId: string; langCode?: string; text: string }

/** What handlers.ts owns: its conversations and its hourly limits. */
export interface AssistantHooks {
  takeSlot(): boolean;
  startDeal(role: "seller" | "buyer" | null, words: string): Promise<void>;
  setupChannel(): Promise<void>;
  deleteData(): Promise<void>;
}

export const ASSISTANT_PER_HOUR = 20;
const TALK_TTL_SEC = 30 * 60;
const KEEP_TURNS = 8;
/** How long one "Send" covers the messages after it; then the bot asks again. A restart asks again too. */
const AGREED_SEC = 24 * 3600;

const TEXT: Record<Lang, {
  first: (to: string) => string; provider: { openai: string; overpay: string }; send: string; dont: string; more: string; kept: string;
  hint: string; hourly: string; down: string; seed: string; key: string; notFound: string; nothing: string; notCreator: string; noForm: string;
  deal: (id: number, what: string, price: string, by: string) => string;
  pass: (n: number, title: string, until: string | null) => string;
  form: { title: (half: 1 | 2, year: number) => string; open: string; income: string; employees: string; base: string; tax: string; months: string;
    you: string; due: (file: string, pay: string) => string; draft: string; button: string };
}> = {
  ru: {
    hint: "Или просто напишите своими словами, что вам нужно: «хочу продать логотип», «какие у меня сделки?», «сколько отложить на налог?»",
    first: (to) => `Ответить может ИИ. Ваше сообщение ему ещё не отправлено.\n\nЕсли нажать «Отправить», текст уйдёт в ${to}. Туда же пойдут ваши следующие сообщения вместе с недавним разговором (до 8 сообщений). Если это нужно для ответа, ИИ получит ваши пропуска и сделки, а у владельца канала ещё доход и последние платежи.\n\nФильтр вырезает адреса Zcash, ссылки с https:// и t.me и длинные ключи, но ловит не всё. Не пишите seed-фразу, пароли и личные данные. Если начнёте сделку, её описание уйдёт в Overpay как есть: адреса и ссылки из него не вырезаются.`,
    provider: { openai: "OpenAI", overpay: "Overpay и ИИ-модель за ним" }, send: "Отправить", dont: "Не отправлять", more: "Кто что видит",
    kept: "Сообщение не отправлено ИИ. Всё доступно командами:",
    hourly: "За последний час вы написали ассистенту очень много. Попробуйте позже или выберите команду: /help",
    down: "Ассистент сейчас не отвечает. Всё доступно командами:",
    seed: "Это похоже на seed-фразу кошелька. ИИ я её не передал. Удалите это сообщение и никому её не показывайте: по ней можно забрать все ваши деньги.",
    key: "Это похоже на закрытый ключ или токен доступа. ИИ я его не передал. Удалите сообщение. Если ключ настоящий, считайте, что его видели: переведите деньги на новый кошелёк или замените ключ.",
    notFound: "Не нашёл такой номер среди ваших. Спросите, например: «какие у меня сделки?»",
    nothing: "Сейчас от вас ничего не нужно.",
    notCreator: "Это доступно только владельцу канала.",
    noForm: "Для этого полугодия черновика нет: форма составляется с 2026 года.",
    deal: (id, what, price, by) => `Kepil №${id}: «${what}»\nЦена: ${price}\nСрок: ${by}`,
    pass: (n, title, until) => `Пропуск №${n} в «${title}»${until ? `, действует до ${until}` : ""}.`,
    form: {
      title: (half, year) => `Черновик формы 910.00 за ${half} полугодие ${year} года`,
      open: "Полугодие ещё не закончилось: суммы вырастут с новыми платежами.",
      income: "001 Доход", employees: "002 Уменьшение на расходы по работникам", base: "003 Доход для расчёта налога", tax: "004 Налог",
      months: "По месяцам",
      you: "Строки 005–010 (ваши соцплатежи) заполните сами или с бухгалтером: в Qaqpa этих данных нет.",
      due: (file, pay) => `Сдать до ${file}, заплатить до ${pay}.`,
      draft: "Суммы посчитала программа, не ИИ. Это черновик для бухгалтера: в налоговую ничего не отправлено.", button: "Открыть в Esep",
    },
  },
  en: {
    hint: "Or just write what you need in your own words: “I want to sell a logo”, “what deals do I have?”, “how much should I set aside for tax?”",
    first: (to) => `An AI can answer this. Your message has not been sent to it yet.\n\nIf you tap “Send”, the text goes to ${to}. So do your next messages, with the recent conversation (up to 8 messages). When an answer needs it, the AI also gets your passes and deals and, for the channel's owner, the income and latest payments.\n\nA filter cuts out Zcash addresses, https:// and t.me links and long keys, but it misses things. Do not write a seed phrase, passwords or personal details. If you start a deal, its description goes to Overpay as written: addresses and links are not cut out of it.`,
    provider: { openai: "OpenAI", overpay: "Overpay and the AI model behind it" }, send: "Send", dont: "Don't send", more: "Who sees what",
    kept: "Your message was not sent to the AI. Everything is available as commands:",
    hourly: "You have written to the assistant a lot in the last hour. Try later, or pick a command: /help",
    down: "The assistant is not answering right now. Everything is available as commands:",
    seed: "This looks like a wallet's seed phrase. I have not passed it on to the AI. Delete the message and never show it to anyone: whoever has it can take all your money.",
    key: "This looks like a private key or an access token. I have not passed it on to the AI. Delete the message. If the key is real, treat it as seen: move the money to a new wallet or replace the key.",
    notFound: "I can't find that number among yours. Try asking: “what deals do I have?”",
    nothing: "Nothing is needed from you right now.",
    notCreator: "Only the channel's owner can see this.",
    noForm: "There is no draft for that half-year: the form is drafted from 2026 on.",
    deal: (id, what, price, by) => `Kepil no. ${id}: “${what}”\nPrice: ${price}\nDeadline: ${by}`,
    pass: (n, title, until) => `Pass no. ${n} to “${title}”${until ? `, valid until ${until}` : ""}.`,
    form: {
      title: (half, year) => `Draft of form 910.00, half ${half} of ${year}`,
      open: "The half-year is not over: the figures will grow with new payments.",
      income: "001 Income", employees: "002 Reduction for employees' pay", base: "003 Income the tax is computed on", tax: "004 Tax",
      months: "By month",
      you: "Fill in lines 005–010 (your own social payments) yourself or with your accountant: Qaqpa has no data for them.",
      due: (file, pay) => `File by ${file}, pay by ${pay}.`,
      draft: "Code computed these figures, not the AI. It is a draft for your accountant: nothing has been sent to the tax office.", button: "Open in Esep",
    },
  },
  kk: { // KK: proofread
    hint: "Немесе не керегін өз сөзіңізбен жаза салыңыз: «логотип сатқым келеді», «қандай мәмілелерім бар?», «салыққа қанша бөлу керек?»",
    first: (to) => `Бұған ЖИ жауап бере алады. Хабарламаңыз оған әлі жіберілген жоқ.\n\n«Жіберу» түймесін бассаңыз, мәтін мына жаққа жіберіледі: ${to}. Келесі хабарламаларыңыз да соңғы әңгімемен бірге (8 хабарламаға дейін) сонда жіберіледі. Жауап үшін керек болса, ЖИ рұқсатнамаларыңыз бен мәмілелеріңізді, ал арна иесінің табысы мен соңғы төлемдерін де алады.\n\nСүзгі Zcash мекенжайларын, https:// және t.me сілтемелерін және ұзын кілттерді алып тастайды, бірақ бәрін ұстамайды. Seed-фразаны, құпиясөздерді және жеке деректерді жазбаңыз. Мәміле бастасаңыз, оның сипаттамасы Overpay-ге жазылған күйінде жіберіледі: мекенжайлар мен сілтемелер алынып тасталмайды.`,
    provider: { openai: "OpenAI", overpay: "Overpay және оның артындағы ЖИ моделі" }, send: "Жіберу", dont: "Жібермеу", more: "Кім не көреді",
    kept: "Хабарлама ЖИ-ге жіберілген жоқ. Барлығы командалар арқылы қолжетімді:",
    hourly: "Соңғы бір сағатта ассистентке тым көп жаздыңыз. Кейінірек қайталаңыз немесе команданы таңдаңыз: /help",
    down: "Ассистент қазір жауап бермей тұр. Барлығы командалар арқылы қолжетімді:",
    seed: "Бұл әмиянның seed-фразасына ұқсайды. Мен оны ЖИ-ге жіберген жоқпын. Хабарламаны өшіріңіз және оны ешкімге көрсетпеңіз: ол арқылы бүкіл ақшаңызды алып кетуге болады.",
    key: "Бұл жабық кілтке немесе қолжетімділік токеніне ұқсайды. Мен оны ЖИ-ге жіберген жоқпын. Хабарламаны өшіріңіз. Егер кілт шын болса, оны біреу көрді деп санаңыз: ақшаны жаңа әмиянға аударыңыз немесе кілтті ауыстырыңыз.", // KK: proofread
    notFound: "Мұндай нөмір сіздікілердің арасында жоқ. Мысалы, былай сұраңыз: «қандай мәмілелерім бар?»",
    nothing: "Қазір сізден ештеңе керек емес.",
    notCreator: "Бұл тек арна иесіне қолжетімді.",
    noForm: "Бұл жартыжылдыққа жоба жоқ: нысан 2026 жылдан бастап жасалады.",
    deal: (id, what, price, by) => `Kepil №${id}: «${what}»\nБағасы: ${price}\nМерзімі: ${by}`,
    pass: (n, title, until) => `«${title}» арнасына №${n} рұқсатнама${until ? `, ${until} дейін жарамды` : ""}.`,
    form: {
      title: (half, year) => `910.00 нысанының жобасы, ${year} жылғы ${half}-жартыжылдық`,
      open: "Жартыжылдық әлі аяқталған жоқ: жаңа төлемдермен сомалар өседі.",
      income: "001 Табыс", employees: "002 Қызметкерлер шығысына азайту", base: "003 Салық есептелетін табыс", tax: "004 Салық",
      months: "Айлар бойынша",
      you: "005–010 жолдарын (өз әлеуметтік төлемдеріңізді) өзіңіз немесе бухгалтермен толтырыңыз: Qaqpa-да бұл деректер жоқ.",
      due: (file, pay) => `Тапсыру мерзімі: ${file}, төлеу мерзімі: ${pay}.`,
      draft: "Сомаларды ЖИ емес, бағдарлама есептеді. Бұл бухгалтерге арналған жоба: салық органына ештеңе жіберілген жоқ.", button: "Esep-те ашу",
    },
  },
};

interface Talk { turns: AiTurn[]; said: string[]; at: number }
const talks = new WeakMap<object, Map<string, Talk>>();
function talksOf(ctx: Ctx): Map<string, Talk> {
  let m = talks.get(ctx.db);
  if (!m) { m = new Map(); talks.set(ctx.db, m); }
  const old = ctx.clock.now() - TALK_TTL_SEC;
  for (const [k, v] of m) if (v.at < old) m.delete(k);
  return m;
}
export function forgetTalk(ctx: Ctx, userId: string): void { talksOf(ctx).delete(userId); gateOf(ctx).held.delete(userId); }

/** Who tapped "Send" and when, and the message each person has not decided about yet. Memory only. */
interface Gate { agreed: Map<string, number>; held: Map<string, { text: string; at: number }> }
const gates = new WeakMap<object, Gate>();
function gateOf(ctx: Ctx): Gate {
  let g = gates.get(ctx.db);
  if (!g) { g = { agreed: new Map(), held: new Map() }; gates.set(ctx.db, g); }
  const now = ctx.clock.now();
  for (const [k, at] of g.agreed) if (at < now - AGREED_SEC) g.agreed.delete(k);
  for (const [k, h] of g.held) if (h.at < now - TALK_TTL_SEC) g.held.delete(k);
  return g;
}

/** Holds the message and says where it would go: the person decides before any of it reaches the model. */
async function askFirst(ctx: Ctx, i: AssistantInput, lang: Lang): Promise<void> {
  const x = TEXT[lang];
  gateOf(ctx).held.set(i.userId, { text: i.text, at: ctx.clock.now() });
  await ctx.tg.sendMessage(i.chatId, x.first(ctx.assistantAi ? x.provider.openai : x.provider.overpay), {
    buttons: [[{ text: x.send, data: "a:ok" }, { text: x.dont, data: "a:no" }], [{ text: x.more, url: `${ctx.cfg.PUBLIC_BASE_URL}/privacy?lang=${lang}` }]],
  });
}

/** "a:ok" and "a:no" under that notice. False when there is no held message any more (an old or second tap). */
export async function handleAssistantChoice(ctx: Ctx, i: Omit<AssistantInput, "text"> & { data: string }, hooks: AssistantHooks): Promise<boolean> {
  const g = gateOf(ctx);
  const held = g.held.get(i.userId);
  if (!held) return false;
  g.held.delete(i.userId);
  const lang = langFromCode(i.langCode, ctx.cfg.DEFAULT_LANG);
  if (i.data !== "a:ok") { await ctx.tg.sendMessage(i.chatId, `${TEXT[lang].kept}\n\n${t(lang, "start.help")}`); return true; }
  g.agreed.set(i.userId, ctx.clock.now());
  return handleAssistant(ctx, { ...i, text: held.text }, hooks);
}

/** Is there a model to talk to? Not with the scripted fake (demo mode, CI): there the bot shows its help text. */
// Off unless asked for: an OpenAI key (OPENAI_API_KEY) or an Overpay model name (OVERPAY_ASSISTANT_MODEL) turns it on.
export const assistantOn = (ctx: Ctx): boolean =>
  !assistantAi(ctx).simulated && (!!ctx.assistantAi || ctx.cfg.OVERPAY_ASSISTANT_MODEL.toLowerCase() !== "off");

/** A line for the welcome and help texts, "" when there is no assistant to write to. */
export const assistantHint = (ctx: Ctx, lang: Lang): string => (assistantOn(ctx) ? `\n\n${TEXT[lang].hint}` : "");

const ddmmyyyy = (date: string) => date.split("-").reverse().join(".");

/** The 910.00 sheet as a chat message: every figure from tax-form.ts. */
export function formText(f: Form910, lang: Lang): string {
  const x = TEXT[lang].form;
  const v = (code: string) => formatKztText(f.lines.find((l) => l.code === code)?.valueKzt ?? 0);
  return [
    x.title(f.half, f.year),
    ...(f.closed ? [] : [x.open]),
    "",
    `${x.income}: ${v("910.00.001")}`,
    `${x.employees}: ${v("910.00.002")}`,
    `${x.base}: ${v("910.00.003")}`,
    `${x.tax} (${String(f.rate * 100).replace(".", lang === "en" ? "." : ",")}%): ${v("910.00.004")}`,
    "",
    `${x.months}:`,
    ...f.months.map((m) => `${m.month.slice(5)}.${m.month.slice(0, 4)}: ${formatKztText(m.incomeKzt)}`),
    "",
    x.you,
    x.due(ddmmyyyy(f.due.file), ddmmyyyy(f.due.pay)),
    ...f.flags.map((g) => flagText(g, lang)),
    x.draft,
  ].join("\n");
}

const DEAL_BUTTONS: Record<string, { code: string; key: TextKey }> = {
  accept: { code: "acc", key: "btn.accept" }, decline: { code: "dec", key: "btn.decline" }, pay: { code: "pay", key: "btn.pay_in_chat" },
  delivered: { code: "dlv", key: "btn.delivered" }, received: { code: "rcv", key: "btn.received" }, problem: { code: "prb", key: "btn.problem" },
};

async function act(ctx: Ctx, i: AssistantInput, lang: Lang, a: AssistantAction, words: string, hooks: AssistantHooks): Promise<void> {
  const x = TEXT[lang];
  const say = (text: string, buttons?: TgButton[][]) => ctx.tg.sendMessage(i.chatId, text, buttons ? { buttons } : undefined);
  switch (a.type) {
    case "start_deal": await hooks.startDeal(a.role, words); return;
    case "setup_channel": await hooks.setupChannel(); return;
    case "delete_data": await hooks.deleteData(); return;
    case "tax_from_list": await handleEsepCommand(ctx, i); return;
    case "open_deal": {
      const side = dealSide(ctx, i.userId, a.id);
      const d = side && await dealDetail(ctx, i.userId, a.id);
      if (!side || !d) { await say(x.notFound); return; }
      const unit = d.testnet ? "TAZ" : "ZEC";
      const can = d.actions.flatMap((c) => { const b = DEAL_BUTTONS[c.id]; return b ? [[{ text: t(lang, b.key), data: `d:${b.code}:${side.token}` }]] : []; });
      await say(x.deal(d.id, oneLine(d.terms.what).slice(0, 200), `${d.price.zec} ${unit}`, fmtDateTime(Date.parse(d.terms.deliverBy) / 1000)) + (can.length ? "" : `\n\n${x.nothing}`),
        [...can, [{ text: t(lang, "btn.deal_page"), url: d.pageUrl }]]);
      return;
    }
    case "open_pass": {
      const p = passDetail(ctx, i.userId, a.number);
      if (!p) { await say(x.notFound); return; }
      const until = p.expiresAt && (p.status === "active" || p.status === "grace") ? ddmmyyyy(almatyDate(Date.parse(p.expiresAt) / 1000)) : null;
      await say(x.pass(p.number, p.planTitle, until), [
        ...(p.channelUrl ? [[{ text: t(lang, "btn.join"), url: p.channelUrl }]] : []),
        [{ text: t(lang, "btn.pass_page"), url: p.pageUrl }],
      ]);
      return;
    }
    case "tax_sheet": {
      if (creatorTgId(ctx) !== i.userId) { await say(x.notCreator); return; }
      let { year, half } = halfOf(almatyDate(ctx.clock.now()));
      if (a.half === "previous") { if (half === 2) half = 1; else { half = 2; year -= 1; } }
      if (year < FORM_910_FIRST_YEAR) { await say(x.noForm); return; }
      await say(formText(buildForm910(ctx, { year, half }), lang), [[{ text: x.form.button, url: `${ctx.cfg.PUBLIC_BASE_URL}/dashboard/esep` }]]);
      return;
    }
  }
}

/** Answers a free message. False when there is no model here: the caller shows the help text. */
export async function handleAssistant(ctx: Ctx, i: AssistantInput, hooks: AssistantHooks): Promise<boolean> {
  if (!assistantOn(ctx)) return false;
  const lang = langFromCode(i.langCode, ctx.cfg.DEFAULT_LANG);
  const x = TEXT[lang];
  const say = (text: string) => ctx.tg.sendMessage(i.chatId, text);
  const secret = secretKind(i.text);
  if (secret) { await say(secret === "seed" ? x.seed : x.key); return true; }
  if (!gateOf(ctx).agreed.has(i.userId)) { await askFirst(ctx, i, lang); return true; }
  if (!hooks.takeSlot()) { await say(x.hourly); return true; }

  const all = talksOf(ctx);
  const talk: Talk = all.get(i.userId) ?? { turns: [], said: [], at: 0 };
  let r: Awaited<ReturnType<typeof askAssistant>>;
  try {
    r = await askAssistant(ctx, { tgId: i.userId, text: i.text, history: talk.turns, lang });
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    ctx.log.warn("assistant unavailable", { code: e.code });
    await say(`${x.down}\n\n${t(lang, "start.help")}`);
    return true;
  }
  // A deal is read from the person's own last messages, never from the model's retelling of them.
  const said = [...talk.said, i.text.slice(0, 500)].slice(-3);
  if (r.action) {
    // The screen that opens has its own conversation; what led to it is done.
    all.set(i.userId, { turns: [...talk.turns, { role: "user", content: redactForAi(i.text) }, { role: "assistant", content: `(opened: ${r.action.type})` }].slice(-KEEP_TURNS) as AiTurn[], said: [], at: ctx.clock.now() });
    await act(ctx, i, lang, r.action, said.join("\n"), hooks);
    return true;
  }
  all.set(i.userId, { turns: [...talk.turns, { role: "user", content: redactForAi(i.text) }, { role: "assistant", content: r.text }].slice(-KEEP_TURNS) as AiTurn[], said, at: ctx.clock.now() });
  await say(r.text);
  return true;
}
