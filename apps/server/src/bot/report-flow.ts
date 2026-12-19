// /esep in a private chat: points to the Esep-for-hire page (/esep), where anyone uploads a list of received payments,
// pays one small shielded price and gets an Esep draft for their accountant. Nothing is uploaded through the bot: a
// chat history is a worse place for income data than a page whose data is deleted after 7 days.
import type { Ctx } from "@qaqpa/core/ports";
import { langFromCode, type Lang } from "@qaqpa/core/texts";
import { reportPriceZat, REPORT_KEEP_SEC, REPORT_MAX_ROWS } from "@qaqpa/core/reports";
import { zatToZec } from "@qaqpa/core/money";

const TEXT: Record<Lang, { body: (price: string, rows: number, days: number) => string; button: string }> = {
  en: {
    body: (price, rows, days) =>
      `Esep for hire: upload a CSV of the payments you received (date and ZEC amount, up to ${rows} rows), pay ${price}, `
      + `and get a tax draft for your accountant in English, Russian or Kazakh. It is a draft, not tax advice. `
      + `The list is deleted ${days} days after the report.`,
    button: "Open Esep",
  },
  ru: {
    body: (price, rows, days) =>
      `Esep по запросу: загрузите CSV с полученными платежами (дата и сумма в ZEC, до ${rows} строк), оплатите ${price} `
      + `и получите налоговый черновик для бухгалтера на русском, казахском или английском. Это черновик, не налоговая консультация. `
      + `Список удаляется через ${days} дней после отчёта.`,
    button: "Открыть Esep",
  },
  kk: {
    body: (price, rows, days) =>
      `Сұраныс бойынша Esep: алған төлемдеріңіздің CSV тізімін жүктеңіз (күні және ZEC сомасы, ${rows} жолға дейін), ${price} төлеңіз, `
      + `бухгалтерге арналған салық жобасын қазақ, орыс немесе ағылшын тілінде алыңыз. Бұл жоба, салық кеңесі емес. `
      + `Тізім есептен ${days} күн өткен соң жойылады.`,
    button: "Esep ашу",
  },
};

/** The /esep page link for a language. */
export function esepPageUrl(ctx: Ctx, lang: Lang): string {
  return `${ctx.cfg.PUBLIC_BASE_URL}/esep?lang=${lang}`;
}

/** /esep in a private chat: the offer, its price (TAZ on testnet) and a button to the page. */
export async function handleEsepCommand(ctx: Ctx, i: { chatId: string; langCode?: string }): Promise<void> {
  const lang = langFromCode(i.langCode, ctx.cfg.DEFAULT_LANG);
  const unit = ctx.cfg.NETWORK === "testnet" ? "TAZ" : "ZEC";
  const price = `${zatToZec(reportPriceZat(ctx.cfg))} ${unit}`;
  const url = esepPageUrl(ctx, lang);
  const text = `${TEXT[lang].body(price, REPORT_MAX_ROWS, REPORT_KEEP_SEC / 86400)}\n\n${url}`;
  await ctx.tg.sendMessage(i.chatId, text, { buttons: [[{ text: TEXT[lang].button, url }]] });
}
