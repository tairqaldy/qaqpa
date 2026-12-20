// The "landing/film" namespace: the two videos on the landing. `film*` is the 58-second launch film (with music),
// right under the proof strip, the hook. `demo*` is the full walkthrough of the live site and the Telegram bot
// (no sound, sped up 2.5×, 1:58), above the FAQ, the evidence.
// EN, RU and KK are complete. KK needs a native proofread (Amina).
// RU strings keep a no-break space after one-letter words (в, и) so none hangs at a line end.

import { defineDict } from "../core";

export const film = defineDict({
  en: {
    play: "Play",
    filmLabel: "The 60-second film",
    filmH2: "Qaqpa in one minute",
    filmPlay: "Play the 60-second film (with sound)",
    demoLabel: "Full demo, no sound",
    demoH2: "Every screen, working",
    demoLead:
      "The live site, creator setup, the dashboard and the Mini App, then a real Kepil deal in Telegram that ends in a refund. Sped up 2.5×, about two minutes.",
    demoPlay: "Play the full demo (no sound)",
  },
  ru: {
    play: "Смотреть",
    filmLabel: "Фильм за 60 секунд",
    filmH2: "Qaqpa за\u00A0минуту",
    filmPlay: "Смотреть фильм за 60 секунд (со звуком)",
    demoLabel: "Полное демо, без звука",
    demoH2: "Каждый экран в\u00A0работе",
    demoLead:
      "Сайт, настройка канала, кабинет автора и\u00A0Mini App, затем настоящая сделка Kepil в\u00A0Telegram, которая закончилась возвратом денег. Ускорено в\u00A02,5 раза, около двух минут.",
    demoPlay: "Смотреть полное демо (без звука)",
  },
  kk: {
    play: "Көру",
    filmLabel: "60 секундтық фильм",
    filmH2: "Qaqpa бір минутта",
    filmPlay: "60 секундтық фильмді көру (дыбысымен)",
    demoLabel: "Толық демо, дыбыссыз",
    demoH2: "Әр экран жұмыс үстінде",
    demoLead:
      "Сайт, арнаны баптау, автор кабинеті мен Mini App, содан кейін Telegram-дағы нақты Kepil мәмілесі: ол ақшаны қайтарумен аяқталды. 2,5 есе жылдамдатылған, шамамен екі минут.",
    demoPlay: "Толық демоны көру (дыбыссыз)",
  },
});
