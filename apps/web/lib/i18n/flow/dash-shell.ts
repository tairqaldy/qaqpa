// Words of the dashboard frame (flow spec §6 intro, §6.1; job B1): the sign-in card, sample mode and the shell
// around every tab. EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape, so a missing key
// is a type error and nothing on a Kazakh screen falls back to Russian.
//
// The rest of the sign-in card already lives in lib/i18n/common.ts (read-only for this build) in all three
// languages, and the card reads it from there: dashboard.signInTitle, signInBody, tokenLabel, tokenEmpty, checking,
// refused, expiredSession; button.signIn, button.signOut; error.rateLimited, error.network, error.generic;
// banner.mock (the sample banner); dashboard.nav.* (the tabs).

import { defineDict, type Strings } from "../core";

const en = {
  signIn: {
    /** §6.1 the label above the title. */
    label: "Creator dashboard",
    /** The icon button inside the token field (its accessible name). */
    show: "Show token",
    hide: "Hide token",
    /** StatefulButton's done face, while the card folds away. */
    signedIn: "Signed in",
    /** The hairline between the two buttons. */
    or: "or",
    /** §6.1 the secondary button: opens the dashboard with sample numbers, no token, no admin request. */
    sample: "Look around with sample data",
    /** Under the token field when the admin API answers 404 (the public address keeps it closed). */
    private: "This server's dashboard is private. Look around with sample data.",
  },
  sample: {
    /** §6.1 the button at the end of the sample banner. */
    exit: "Exit sample",
    /** §6.1 added to the overview hero's label in sample mode (B2 reads it). */
    heroSuffix: "· sample",
  },
  shell: {
    /** The tab list's name for screen readers. */
    sections: "Dashboard sections",
    /** The region around the testnet and sample banners. */
    notices: "Notices",
  },
};

const ru: Strings<typeof en> = {
  signIn: {
    label: "Кабинет автора",
    show: "Показать токен",
    hide: "Скрыть токен",
    signedIn: "Вход выполнен",
    or: "или",
    sample: "Посмотреть на примере",
    private: "Кабинет этого сервера закрыт. Посмотрите на примере.",
  },
  sample: {
    exit: "Выйти из примера",
    heroSuffix: "· пример",
  },
  shell: {
    sections: "Разделы кабинета",
    notices: "Уведомления",
  },
};

const kk: Strings<typeof en> = {
  signIn: {
    label: "Автор кабинеті",
    show: "Токенді көрсету",
    hide: "Токенді жасыру",
    signedIn: "Кіру орындалды",
    or: "немесе",
    sample: "Үлгі деректермен қарау",
    private: "Бұл сервердің кабинеті жабық. Үлгі деректермен қараңыз.",
  },
  sample: {
    exit: "Үлгіден шығу",
    heroSuffix: "· үлгі",
  },
  shell: {
    sections: "Кабинет бөлімдері",
    notices: "Хабарламалар",
  },
};

export const dashShell = defineDict({ en, ru, kk });
