// The "landing/shared" namespace: words every landing part uses (.loop/web/landing-spec.md §1.8).
// EN, RU and KK are complete. KK needs a native proofread (Amina).
// `kkNote` says what the content pages' shared.kkNote says (lib/i18n/content.ts), worded for a page whose headings are
// Kazakh: only part of the landing's body text still falls back to RU.

import { defineDict } from "../core";

export const shared = defineDict({
  en: {
    /** The chip on every invented figure (SampleTag). */
    sample: "Sample",
    /** Screen-reader note after an external link's text. */
    newTab: "opens in a new tab",
    replay: "Replay",
    /** Shown on the landing for KK only, under the hero's note: KK body text still falls back to RU (spec open item O6). */
    kkNote: "Parts of this page are in Russian for now.",
  },
  ru: {
    sample: "Пример",
    newTab: "откроется в новой вкладке",
    replay: "Повторить",
    kkNote: "Часть текста на\u00A0этой странице пока на\u00A0русском.",
  },
  kk: {
    sample: "Үлгі",
    newTab: "жаңа қойындыда ашылады",
    replay: "Қайталау",
    kkNote: "Бұл беттегі мәтіннің бір бөлігі әзірге орыс тілінде.",
  },
});
