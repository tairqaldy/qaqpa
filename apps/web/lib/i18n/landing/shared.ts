// The "landing/shared" namespace: words every landing part uses (.loop/web/landing-spec.md §1.8).
// EN, RU and KK are complete. KK needs a native proofread (Amina).

import { defineDict } from "../core";

export const shared = defineDict({
  en: {
    /** The chip on every invented figure (SampleTag). */
    sample: "Sample",
    /** Screen-reader note after an external link's text. */
    newTab: "opens in a new tab",
    replay: "Replay",
  },
  ru: {
    sample: "Пример",
    newTab: "откроется в новой вкладке",
    replay: "Повторить",
  },
  kk: {
    sample: "Үлгі",
    newTab: "жаңа қойындыда ашылады",
    replay: "Қайталау",
  },
});
