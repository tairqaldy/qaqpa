// The "errors" namespace: app/error.tsx and app/global-error.tsx.
// global-error renders without providers, so it reads this dictionary with makeT() from ./core.
// EN, RU and KK complete (KK needs a native proofread).
// Facts behind the copy: no web route sends money; payouts run only from a server job (docs/security.md,
// "Payouts only from a job"), so a broken page can't move or lose a payment.

import { defineDict } from "./core";

export const errors = defineDict({
  en: {
    title: "Something broke on our side.",
    body: "This page can't move money, so nothing was charged here. Payments are made in your wallet and live on the Zcash chain, and the server keeps matching them on its own.",
    pass: "Paying for a pass? Your pass link still works. Reload it in a moment.",
    deal: "In a deal? Your deal link still works, and the deal keeps running on the server. Reload it in a moment.",
    retry: "Try again",
    home: "Go home",
    bot: "Open the bot",
    errorId: "Error ID",
    copy: "Copy error ID",
    copied: "Copied",
    report: "If it keeps happening, open an issue on GitHub and include the error ID.",
    docTitle: "Something broke · Qaqpa",
  },
  ru: {
    title: "У нас что-то сломалось.",
    body: "Эта страница не может переводить деньги, поэтому здесь ничего не списано. Платежи делаются в вашем кошельке и хранятся в блокчейне Zcash, а сервер сам продолжает их сопоставлять.",
    pass: "Оплачиваете пропуск? Ссылка на него работает. Обновите страницу чуть позже.",
    deal: "Идёт сделка? Ссылка на неё работает, а сама сделка продолжается на сервере. Обновите страницу чуть позже.",
    retry: "Попробовать снова",
    home: "На главную",
    bot: "Открыть бота",
    errorId: "ID ошибки",
    copy: "Скопировать ID ошибки",
    copied: "Скопировано",
    report: "Если повторяется, откройте issue на GitHub и укажите ID ошибки.",
    docTitle: "Что-то сломалось · Qaqpa",
  },
  kk: {
    title: "Бізде бірдеңе бұзылды.",
    body: "Бұл бет төлем жүргізбейді, сондықтан мұнда ештеңе есептен шығарылған жоқ. Төлемдер әмияныңызда жасалады және Zcash блокчейнінде сақталады, ал сервер оларды өзі салыстыруды жалғастырады.",
    pass: "Рұқсат үшін төлеп жатырсыз ба? Сілтемеңіз жұмыс істейді. Бетті сәлден кейін жаңартыңыз.",
    deal: "Мәміле жүріп жатыр ма? Мәміле сілтемесі жұмыс істейді, ал мәміле серверде жалғасады. Бетті сәлден кейін жаңартыңыз.",
    retry: "Қайталау",
    home: "Басты бетке",
    bot: "Ботты ашу",
    errorId: "Қате ID",
    copy: "Қате ID көшіру",
    copied: "Көшірілді",
    report: "Қайталана берсе, GitHub-та issue ашып, қате ID-ін көрсетіңіз.",
    docTitle: "Бірдеңе бұзылды · Qaqpa",
  },
});
