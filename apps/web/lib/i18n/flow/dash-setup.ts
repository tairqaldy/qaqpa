// Words of the dashboard's setup checklist (flow spec §6.3, R27; job B3): components/dashboard/setup-checklist.tsx.
// EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape, so a missing key is a type error
// and nothing on a Kazakh screen falls back to Russian. Product names stay Latin in every language (Esep).
// The five step names are the spec's; each one is a thing the creator does or a fact the server checks, so none
// of them promises more than its done rule tests (zecd answers; a plan of the creator's has a Telegram join link;
// a plan exists; a pass payment is in the ledger; Esep drafted a report in this browser).

import { defineDict, type Strings } from "../core";

const en = {
  title: "Set up your channel",
  /** {done}: 0–5. */
  count: "{done} of 5",
  steps: {
    zecd: "The server watches the network",
    bot: "The bot can manage your channel",
    plan: "Create a plan",
    payment: "Get your first payment",
    esep: "Draft an Esep report",
  },
  /** Read before each step's name by screen readers. */
  state: {
    done: "Done",
    todo: "To do",
  },
  /** Said politely when a step turns done while the page is open. {step} is the step's name. */
  stepDone: "{step}: done",
  copy: {
    label: "Copy join link",
    done: "Copied",
    said: "Join link copied",
    /** Row 4 when the creator has no plan of their own yet: there is no link to copy. */
    needPlan: "Create a plan first",
    /** The clipboard refused; the link is printed under this line so it can be copied by hand. */
    failed: "Couldn't copy. Select the link and copy it by hand:",
  },
  complete: "Setup complete",
};

const ru: Strings<typeof en> = {
  title: "Настройте канал",
  count: "{done} из 5",
  steps: {
    zecd: "Сервер следит за сетью",
    bot: "Бот управляет каналом",
    plan: "Создайте тариф",
    payment: "Получите первый платёж",
    esep: "Сделайте черновик Esep",
  },
  state: {
    done: "Готово",
    todo: "Сделать",
  },
  stepDone: "{step}: готово",
  copy: {
    label: "Скопировать ссылку",
    done: "Скопировано",
    said: "Ссылка скопирована",
    needPlan: "Сначала создайте тариф",
    failed: "Не получилось скопировать. Выделите ссылку и скопируйте вручную:",
  },
  complete: "Настройка завершена",
};

const kk: Strings<typeof en> = {
  title: "Арнаңызды баптаңыз",
  /** Short, so the title and the count share one line in the 4-column slot at 1440 (the row stays at the skeleton's 300 px). */
  count: "{done}/5",
  steps: {
    zecd: "Сервер желіні бақылайды",
    bot: "Бот арнаңызды басқара алады",
    plan: "Тариф жасаңыз",
    payment: "Алғашқы төлемді алыңыз",
    esep: "Esep есебінің жобасын жасаңыз",
  },
  state: {
    done: "Орындалды",
    todo: "Орындау керек",
  },
  stepDone: "{step}: орындалды",
  copy: {
    label: "Сілтемені көшіру",
    done: "Көшірілді",
    said: "Сілтеме көшірілді",
    needPlan: "Алдымен тариф жасаңыз",
    failed: "Көшіру мүмкін болмады. Сілтемені белгілеп, қолмен көшіріңіз:",
  },
  complete: "Баптау аяқталды",
};

export const dashSetup = defineDict({ en, ru, kk });
