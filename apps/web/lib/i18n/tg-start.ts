// The Mini App's "Get started" screen (components/tg/screens/start.tsx). The three steps themselves reuse the
// site's /start strings (start.ts); these are only the screen's own frame around them.
import { defineDict, type Strings } from "./core";

const en = {
  title: "Your first private payment",
  lead: "Three steps, about five minutes. Test coins only: nothing here costs real money.",
  progress: "Step {n} of 3",
  allDone: "All three steps done",
  doneTitle: "You made a shielded payment",
  doneBody:
    "A real Zcash payment on testnet. The chain shows that a payment happened, not who paid whom or how much. Paying for a channel works the same way.",
  doneHome: "Back to home",
  keys: "Qaqpa never holds your keys. You pay from your own wallet, and only you can spend from it. Never type your seed phrase into Telegram.",
};

const ru: Strings<typeof en> = {
  title: "Ваш первый приватный платёж",
  lead: "Три шага, около пяти минут. Только тестовые монеты: здесь ничего не стоит настоящих денег.",
  progress: "Шаг {n} из 3",
  allDone: "Все три шага пройдены",
  doneTitle: "Вы сделали экранированный платёж",
  doneBody:
    "Настоящий платёж Zcash в тестовой сети. Блокчейн показывает, что платёж был, но не кто кому и сколько заплатил. Оплата доступа к каналу работает так же.",
  doneHome: "На главную",
  keys: "Qaqpa никогда не хранит ваши ключи. Вы платите из своего кошелька, и тратить из него можете только вы. Никогда не вводите сид-фразу в Telegram.",
};

const kk: Strings<typeof en> = {
  title: "Алғашқы құпия төлеміңіз",
  lead: "Үш қадам, шамамен бес минут. Тек тест монеталары: мұнда ештеңе нақты ақша тұрмайды.",
  progress: "{n}-қадам, барлығы 3",
  allDone: "Үш қадамның бәрі өтті",
  doneTitle: "Сіз экрандалған төлем жасадыңыз",
  doneBody:
    "Тест желісіндегі нақты Zcash төлемі. Блокчейн төлемнің болғанын көрсетеді, бірақ кім кімге қанша төлегенін көрсетпейді. Арнаға кіру төлемі де осылай жұмыс істейді.",
  doneHome: "Басты бетке",
  keys: "Qaqpa сіздің кілттеріңізді ешқашан сақтамайды. Сіз өз әмияныңыздан төлейсіз, одан тек сіз ғана жұмсай аласыз. Сид-фразаны Telegram-ға ешқашан жазбаңыз.",
};

export const tgStart = defineDict({ en, ru, kk });
