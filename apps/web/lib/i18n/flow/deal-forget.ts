// Words of "Delete my data" on the deal page (components/deal/parts/deal-forget.tsx): the button, the tray, the
// refusal lines, the inline errors and the done state. EN, RU and KK are complete: `ru` and `kk` are typed as the full
// English shape, so a missing key is a type error. KK needs a native proofread (Dec 20).
// Truth (packages/core/src/deals.ts forgetDealSide, PRIV-6): it works once the deal is released, refunded, cancelled
// or expired and every payout of it is confirmed. It unlinks this side's Telegram account, erases the memos of the
// deal's payments, this side's words in a dispute (and the seller's delivery note), the seller's payout address, and
// the buyer's refund address when the deal settled (else it stays, so a late payment can go back: refundAddressKept),
// then retires this side's link. A side a Telegram account holds answers 401: delete it in the bot with /forget.

import { defineDict, type Strings } from "../core";

const en = {
  button: "Delete my data",
  title: "Delete my data?",
  body: "Qaqpa unlinks your Telegram account from your side of this deal, erases the payment memos and what you wrote, and retires this link: it stops working here and in the bot. Kepil's records keep the deal's amounts, dates and steps, without your Telegram account. Payments on the chain stay there.",
  seller: "Your payout address is erased too.",
  buyer: "Your refund address is erased too. If money could still reach the deal address, it stays instead, so that money can go back to you.",
  delete: "Delete",
  deleted: "Deleted",
  cancel: "Cancel",
  /** In place of "Cancel" once only the bot can delete this side (after a 401): there is nothing to cancel. */
  close: "Close",
  openBot: "Open the bot",
  newTab: "opens in a new tab",
  /** Inline after a 401 or a 409, in our words (the server's DEAL_FORGET_REFUSED_* and the actor check). */
  refused: {
    telegram: "This side of the deal is linked to your Telegram account. Delete your data in the bot: send /forget.",
    open: "This deal is not over yet. Your data can be deleted once it is released, refunded, cancelled or expired.",
    payout: "A payout or refund of this deal is still on its way. Try again once it is confirmed.",
  },
  error: {
    notFound: "This link no longer opens a deal, so there is nothing to delete here.",
    failed: "Couldn't delete right now. Nothing changed; try again in a moment.",
  },
  /** The page after a 200. */
  done: {
    title: "Done",
    body: "This link no longer opens the deal, and no Telegram account is linked to your side of it.",
    /** DealForgetResponse.refundAddressKept */
    kept: "Your refund address stays, so money that still reaches the deal address can go back to you.",
    home: "Home",
  },
};

const ru: Strings<typeof en> = {
  button: "Удалить мои данные",
  title: "Удалить мои данные?",
  body: "Qaqpa отвяжет ваш Telegram от вашей стороны сделки, сотрёт мемо платежей и то, что вы написали, и отключит ссылку: она перестанет работать здесь и в боте. В учёте Kepil останутся суммы, даты и шаги сделки, без вашего Telegram. Платежи в блокчейне останутся там.",
  seller: "Ваш адрес для выплаты тоже будет стёрт.",
  buyer: "Ваш адрес для возврата тоже будет стёрт. Если на адрес сделки ещё могут прийти деньги, он останется, чтобы эти деньги вернулись к вам.",
  delete: "Удалить",
  deleted: "Удалено",
  cancel: "Отмена",
  close: "Закрыть",
  openBot: "Открыть бот",
  newTab: "откроется в новой вкладке",
  refused: {
    telegram: "Эта сторона сделки привязана к вашему аккаунту Telegram. Удалите данные в боте: отправьте /forget.",
    open: "Сделка ещё не завершена. Данные можно удалить, когда деньги будут выплачены или возвращены, либо сделка будет отменена или истечёт.",
    payout: "Выплата или возврат по этой сделке ещё в пути. Попробуйте снова, когда они подтвердятся.",
  },
  error: {
    notFound: "Эта ссылка больше не открывает сделку, поэтому удалять здесь нечего.",
    failed: "Не получилось удалить. Ничего не изменилось; попробуйте чуть позже.",
  },
  done: {
    title: "Готово",
    body: "Ссылка больше не открывает сделку, и к вашей стороне не привязан ни один Telegram-аккаунт.",
    kept: "Ваш адрес для возврата остаётся, чтобы деньги, которые ещё придут на адрес сделки, вернулись к вам.",
    home: "На главную",
  },
};

// KK: proofread welcome (Dec 20).
const kk: Strings<typeof en> = {
  button: "Деректерімді жою",
  title: "Деректеріңізді жоясыз ба?",
  body: "Qaqpa Telegram аккаунтыңызды мәміледегі сіздің тарапыңыздан ажыратады, төлем мемоларын және сіз жазған мәтінді өшіреді, бұл сілтемені жабады: ол осында да, ботта да жұмыс істемейді. Kepil есебінде мәміленің сомалары, күндері мен қадамдары Telegram аккаунтыңызсыз сақталады. Блокчейндегі төлемдер сонда қалады.",
  seller: "Төлем алатын мекенжайыңыз да өшіріледі.",
  buyer: "Қайтарым мекенжайыңыз да өшіріледі. Бірақ мәміле мекенжайына ақша әлі келуі мүмкін болса, ол сақталады: сол ақша сізге қайтуы үшін.",
  delete: "Жою",
  deleted: "Жойылды",
  cancel: "Бас тарту",
  close: "Жабу",
  openBot: "Ботты ашу",
  newTab: "жаңа бетте ашылады",
  refused: {
    telegram: "Мәміленің бұл жағы Telegram аккаунтыңызға байланысты. Деректерді ботта жойыңыз: /forget жіберіңіз.",
    open: "Мәміле әлі аяқталған жоқ. Ақша төленгенде немесе қайтарылғанда, не мәміле тоқтатылғанда немесе мерзімі өткенде деректерді жоюға болады.",
    payout: "Бұл мәміленің төлемі немесе қайтарымы әлі жолда. Ол расталғанда қайталап көріңіз.",
  },
  error: {
    notFound: "Бұл сілтеме енді мәмілені ашпайды, сондықтан мұнда жоятын ештеңе жоқ.",
    failed: "Қазір жою мүмкін болмады. Ештеңе өзгерген жоқ; сәлден соң қайталап көріңіз.",
  },
  done: {
    title: "Дайын",
    body: "Сілтеме енді мәмілені ашпайды, ал сіздің тарапыңызға ешбір Telegram аккаунты байланбаған.",
    kept: "Қайтарым мекенжайыңыз сақталады: мәміле мекенжайына әлі келетін ақша сізге қайтуы үшін.",
    home: "Басты бет",
  },
};

export const dealForget = defineDict({ en, ru, kk });
