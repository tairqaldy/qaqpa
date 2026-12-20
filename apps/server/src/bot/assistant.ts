// The assistant in the chat: what a person writes outside a running step goes to core/assistant.ts, and the tool the model
// chose opens one of the bot's own screens here. No tool moves money or deletes: those wait for a tap on the buttons shown.
// The last few turns are kept in memory for 30 minutes and nowhere else (docs/privacy.md).
import { assistantAi } from "@qaqpa/core/openai";
import type { Ctx, TgButton } from "@qaqpa/core/ports";
import { askAssistant, looksLikeSeedPhrase, redactForAi, type AssistantAction } from "@qaqpa/core/assistant";
import { AppError } from "@qaqpa/core/common";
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

const TEXT: Record<Lang, {
  hint: string; first: string; hourly: string; down: string; seed: string; notFound: string; nothing: string; notCreator: string; noForm: string;
  deal: (id: number, what: string, price: string, by: string) => string;
  pass: (n: number, title: string, until: string | null) => string;
  form: { title: (half: 1 | 2, year: number) => string; open: string; income: string; employees: string; base: string; tax: string; months: string;
    you: string; due: (file: string, pay: string) => string; draft: string; button: string };
}> = {
  ru: {
    hint: "Или просто напишите своими словами, что вам нужно: «хочу продать логотип», «какие у меня сделки?», «сколько отложить на налог?»",
    first: "Вам отвечает ИИ. Ваши сообщения уходят ИИ-модели без адресов и ссылок. Не присылайте seed-фразу и ключи.",
    hourly: "За последний час вы написали ассистенту очень много. Попробуйте позже или выберите команду: /help",
    down: "Ассистент сейчас не отвечает. Всё доступно командами:",
    seed: "Это похоже на seed-фразу кошелька. Я никуда её не передал. Удалите это сообщение и никому её не показывайте: по ней можно забрать все ваши деньги.",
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
    first: "An AI is answering you. Your messages go to an AI model, without addresses or links. Never send a seed phrase or keys.",
    hourly: "You have written to the assistant a lot in the last hour. Try later, or pick a command: /help",
    down: "The assistant is not answering right now. Everything is available as commands:",
    seed: "This looks like a wallet's seed phrase. I have not passed it on. Delete the message and never show it to anyone: whoever has it can take all your money.",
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
    first: "Сізге ЖИ жауап береді. Хабарламаларыңыз ЖИ моделіне мекенжайлар мен сілтемелерсіз жіберіледі. Seed-фраза мен кілттерді жібермеңіз.",
    hourly: "Соңғы бір сағатта ассистентке тым көп жаздыңыз. Кейінірек қайталаңыз немесе команданы таңдаңыз: /help",
    down: "Ассистент қазір жауап бермей тұр. Барлығы командалар арқылы қолжетімді:",
    seed: "Бұл әмиянның seed-фразасына ұқсайды. Мен оны ешкімге жіберген жоқпын. Хабарламаны өшіріңіз және оны ешкімге көрсетпеңіз: ол арқылы бүкіл ақшаңызды алып кетуге болады.",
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
export function forgetTalk(ctx: Ctx, userId: string): void { talksOf(ctx).delete(userId); }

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
  if (looksLikeSeedPhrase(i.text)) { await say(x.seed); return true; }
  if (!hooks.takeSlot()) { await say(x.hourly); return true; }

  const all = talksOf(ctx);
  const talk: Talk = all.get(i.userId) ?? { turns: [], said: [], at: 0 };
  const firstTurn = !talk.turns.length;
  let r: Awaited<ReturnType<typeof askAssistant>>;
  try {
    r = await askAssistant(ctx, { tgId: i.userId, text: i.text, history: talk.turns, lang });
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    ctx.log.warn("assistant unavailable", { code: e.code });
    await say(`${x.down}\n\n${t(lang, "start.help")}`);
    return true;
  }
  // The AI notice comes with the first real answer, so a model that is down does not repeat it on every message.
  if (firstTurn) await say(x.first);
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
