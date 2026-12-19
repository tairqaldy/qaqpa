// User-facing strings for the Telegram bot (RU and EN; Kazakh falls back to RU until a native speaker writes it).
// Placeholders look like {name}. Tone: "shielded payment", "Kepil holds the money", testnet label.
// Never: anonymous, untraceable, trustless, guaranteed. Dameli polishes the wording.

export type Lang = "ru" | "en" | "kk";

const RU = {
  // passes
  "pass.join_dm": "Чтобы войти в «{title}», оплатите доступ: {price} за период. Оплата — закрытая (shielded payment) в ZEC, без аккаунта. Нажмите кнопку, откроется страница оплаты.",
  "pass.welcome": "Добро пожаловать в «{title}»! Пропуск №{number} действует до {date}. Продлить можно на странице пропуска.",
  "pass.welcome_lifetime": "Добро пожаловать в «{title}»! Пропуск №{number} — навсегда.",
  "pass.renewed": "Пропуск №{number} продлён до {date}. Спасибо!",
  "pass.partial": "Мы получили часть платежа за пропуск №{number}. Остаток и адрес — на странице пропуска.",
  "pass.reminder": "Пропуск №{number} в «{title}» заканчивается через {days} дн. Продлить: страница пропуска.",
  "pass.grace": "Пропуск №{number} в «{title}» закончился. Доступ сохранён до {date} — продлите, чтобы остаться.",
  "pass.removed": "Доступ к «{title}» закончился, и вы удалены из канала. Чтобы вернуться, оплатите снова на странице пропуска.",
  "pass.bind_active": "Пропуск привязан к вашему Telegram. Вот ваша одноразовая ссылка в «{title}» (действует 1 час):",
  "pass.bind_pending": "Пропуск привязан к вашему Telegram. Как только платёж подтвердится, пришлём ссылку в «{title}». Статус — на странице пропуска.",
  "pass.rejoin": "Для «{title}» у вас уже есть пропуск №{number}. Добро пожаловать обратно.",
  // generic
  "start.help": "Qaqpa: платный доступ в закрытые каналы и безопасные сделки Kepil (testnet: тестовые монеты, без реальной стоимости).\n\n/deal — новая сделка Kepil\n/deals — мои сделки",
  "errors.generic": "Что-то пошло не так. Попробуйте ещё раз чуть позже.",
  "errors.app": "{message}",
  "errors.not_found": "Ссылка не найдена или устарела.",
  "errors.not_yours": "Эта кнопка не для вашего аккаунта.",
  // buttons
  "btn.pay": "Оплатить доступ",
  "btn.pass_page": "Страница пропуска",
  "btn.renew": "Продлить",
  "btn.join": "Войти в канал",
  "btn.deal_page": "Страница сделки",
  "btn.accept": "Принять",
  "btn.decline": "Отклонить",
  "btn.delivered": "Передано",
  "btn.received": "Получил, всё хорошо",
  "btn.problem": "Проблема",
  "btn.confirm": "Подтвердить",
  "btn.edit": "Изменить",
  "btn.buyer": "Я покупаю",
  "btn.seller": "Я продаю",
  // deals
  "deal.ask_role": "Новая сделка Kepil. Kepil держит деньги, пока обе стороны не выполнят условия. Вы покупатель или продавец?",
  "deal.ask_text": "Опишите сделку своими словами: что, цена в ZEC и срок. Например: «продаю канал @name за 0.05 ZEC, передам до 20:00».",
  "deal.terms_card": "Условия сделки:\n• {what}\n• Цена: {price} ZEC (комиссия Kepil {fee} ZEC)\n• Срок: {deliverBy}\n• Проверка: {acceptance}\n\nТестовая сеть: монеты без реальной стоимости. Верно?",
  "deal.acceptance.bot_owner_check": "бот проверит нового владельца канала",
  "deal.acceptance.buyer_confirms": "покупатель подтверждает получение",
  "deal.acceptance.bot_username_check": "бот проверит имя пользователя",
  "deal.missing": "Нужно уточнить:\n{questions}",
  "deal.ask_address": "Пришлите ваш адрес ZEC для выплаты (Orchard/unified). Он не меняется после принятия сделки.",
  "deal.ask_address_buyer": "Пришлите ваш адрес ZEC для возврата. Он не меняется после принятия сделки.",
  "deal.refund_address_why": "Зачем адрес возврата: если продавец не выполнит условия, Kepil вернёт деньги сюда.",
  "deal.created_share": "Сделка Kepil №{id} создана. Отправьте второй стороне эту ссылку:\n{shareLink}\n\nВаша страница сделки: {pageLink}",
  "deal.accept_prompt": "Сделка Kepil №{id}. Вам предлагают условия:\n• {what}\n• Цена: {price} ZEC\n• Срок: {deliverBy}\nВы {role}. Принять?",
  "deal.role.buyer": "покупатель",
  "deal.role.seller": "продавец",
  "deal.accepted": "Условия сделки Kepil №{id} приняты. Страница сделки: {pageLink}",
  "deal.accepted_you": "Вы приняли сделку Kepil №{id}. Страница сделки: {pageLink}",
  "deal.declined": "Вы отклонили сделку Kepil №{id}.",
  "deal.cancelled": "Сделка Kepil №{id} отменена.",
  "deal.payment_seen": "Kepil №{id}: платёж виден в сети, ждём подтверждения.",
  "deal.funded_seller_channel": "Kepil №{id}: деньги у Kepil, можно передавать канал.",
  "deal.funded_seller_service": "Kepil №{id}: деньги у Kepil, можно выполнять работу. Когда закончите, нажмите «Передано».",
  "deal.funded_buyer": "Kepil №{id}: Kepil держит ваши деньги. Продавец приступает к выполнению.",
  "deal.transfer_steps": "Как передать канал: Настройки канала → Администраторы → назначьте покупателя → «Передать права владельца». Бот проверит нового владельца сам.",
  "deal.remove_old_owner_hint": "После передачи при желании удалите себя из администраторов.",
  "deal.owner_confirmed": "Kepil №{id}: новый владелец канала подтверждён. Выплата пошла в обработку.",
  "deal.delivered_prompt": "Kepil №{id}: продавец отметил, что всё передано. Всё получено?",
  "deal.delivered_ack": "Отмечено. Покупатель подтвердит получение.",
  "deal.thanks": "Спасибо! Выплата продавцу пошла в обработку.",
  "deal.problem_ack": "Мы пометили сделку как спорную. Деньги остаются у Kepil, оператор разберётся.",
  "deal.disputed": "Kepil №{id}: сделка спорная. Деньги остаются у Kepil до решения оператора.",
  "deal.released": "Kepil №{id}: выплата отправлена. Транзакция: {txid}",
  "deal.refunded": "Kepil №{id}: деньги возвращены. Транзакция: {txid}",
  "deal.refunded_dust": "Kepil №{id}: сделка закрыта. Пришло меньше, чем стоит сетевая комиссия, поэтому возвращать нечего.",
  "deal.expired": "Kepil №{id}: время вышло, сделка закрыта.",
  "deal.custody_warning": "Тестовая сеть: монеты без реальной стоимости. Kepil держит деньги, пока сделка не завершится.",
  "deal.rate_limited": "Слишком много новых сделок. Попробуйте через час.",
  "deal.list_empty": "Открытых сделок нет. Начать: /deal",
  "deal.list_item": "Kepil №{id} — {status}\n{pageLink}",
  "deal.cancel_ok": "Сделка не создана. Начать заново: /deal",
  "deal.expired_conversation": "Разговор устарел. Начните заново: /deal",
} as const;

export type TextKey = keyof typeof RU;

const EN: Record<TextKey, string> = {
  "pass.join_dm": "To join \"{title}\", pay for access: {price} per period. The payment is a shielded ZEC payment, no account needed. Tap the button to open the payment page.",
  "pass.welcome": "Welcome to \"{title}\"! Pass no. {number} is valid until {date}. Renew it on the pass page.",
  "pass.welcome_lifetime": "Welcome to \"{title}\"! Pass no. {number} is yours for good.",
  "pass.renewed": "Pass no. {number} renewed until {date}. Thank you!",
  "pass.partial": "We received part of the payment for pass no. {number}. The remaining amount and address are on the pass page.",
  "pass.reminder": "Pass no. {number} for \"{title}\" ends in {days} days. Renew it on the pass page.",
  "pass.grace": "Pass no. {number} for \"{title}\" has ended. You keep access until {date}; renew to stay.",
  "pass.removed": "Your access to \"{title}\" has ended and you were removed from the channel. Pay again on the pass page to come back.",
  "pass.bind_active": "Your pass is linked to this Telegram account. Here is your one-time link to \"{title}\" (valid for 1 hour):",
  "pass.bind_pending": "Your pass is linked to this Telegram account. When the payment confirms, we will send the link to \"{title}\". Status is on the pass page.",
  "pass.rejoin": "You already have pass no. {number} for \"{title}\". Welcome back.",
  "start.help": "Qaqpa: paid access to private channels and safe Kepil deals (testnet: test coins, no real value).\n\n/deal: new Kepil deal\n/deals: my deals",
  "errors.generic": "Something went wrong. Please try again in a moment.",
  "errors.app": "{message}",
  "errors.not_found": "This link was not found or has expired.",
  "errors.not_yours": "This button is not for your account.",
  "btn.pay": "Pay for access",
  "btn.pass_page": "Pass page",
  "btn.renew": "Renew",
  "btn.join": "Join the channel",
  "btn.deal_page": "Deal page",
  "btn.accept": "Accept",
  "btn.decline": "Decline",
  "btn.delivered": "Delivered",
  "btn.received": "Received, all good",
  "btn.problem": "Problem",
  "btn.confirm": "Confirm",
  "btn.edit": "Edit",
  "btn.buyer": "I am buying",
  "btn.seller": "I am selling",
  "deal.ask_role": "New Kepil deal. Kepil holds the money until both sides keep their part. Are you the buyer or the seller?",
  "deal.ask_text": "Describe the deal in your own words: what, the price in ZEC and the deadline. For example: \"selling channel @name for 0.05 ZEC, handover by 20:00\".",
  "deal.terms_card": "Deal terms:\n• {what}\n• Price: {price} ZEC (Kepil fee {fee} ZEC)\n• Deadline: {deliverBy}\n• Check: {acceptance}\n\nTestnet: coins have no real value. Correct?",
  "deal.acceptance.bot_owner_check": "the bot checks the new channel owner",
  "deal.acceptance.buyer_confirms": "the buyer confirms receipt",
  "deal.acceptance.bot_username_check": "the bot checks the username",
  "deal.missing": "A few details are missing:\n{questions}",
  "deal.ask_address": "Send your ZEC address for the payout (Orchard/unified). It cannot change after the deal is accepted.",
  "deal.ask_address_buyer": "Send your ZEC address for a refund. It cannot change after the deal is accepted.",
  "deal.refund_address_why": "Why a refund address: if the seller does not deliver, Kepil sends the money back here.",
  "deal.created_share": "Kepil deal no. {id} created. Send this link to the other side:\n{shareLink}\n\nYour deal page: {pageLink}",
  "deal.accept_prompt": "Kepil deal no. {id}. You are offered these terms:\n• {what}\n• Price: {price} ZEC\n• Deadline: {deliverBy}\nYou are the {role}. Accept?",
  "deal.role.buyer": "buyer",
  "deal.role.seller": "seller",
  "deal.accepted": "Terms of Kepil deal no. {id} are accepted. Deal page: {pageLink}",
  "deal.accepted_you": "You accepted Kepil deal no. {id}. Deal page: {pageLink}",
  "deal.declined": "You declined Kepil deal no. {id}.",
  "deal.cancelled": "Kepil deal no. {id} was cancelled.",
  "deal.payment_seen": "Kepil no. {id}: the payment is visible on the network, waiting for confirmation.",
  "deal.funded_seller_channel": "Kepil no. {id}: Kepil holds the money, you can transfer the channel now.",
  "deal.funded_seller_service": "Kepil no. {id}: Kepil holds the money, you can start the work. When done, press \"Delivered\".",
  "deal.funded_buyer": "Kepil no. {id}: Kepil holds your money. The seller is getting started.",
  "deal.transfer_steps": "How to transfer the channel: channel settings → Administrators → add the buyer → \"Transfer ownership\". The bot checks the new owner by itself.",
  "deal.remove_old_owner_hint": "After the transfer you may remove yourself from the admins.",
  "deal.owner_confirmed": "Kepil no. {id}: the new channel owner is confirmed. The payout is being prepared.",
  "deal.delivered_prompt": "Kepil no. {id}: the seller says everything is delivered. Did you receive it?",
  "deal.delivered_ack": "Noted. The buyer will confirm receipt.",
  "deal.thanks": "Thank you! The payout to the seller is being prepared.",
  "deal.problem_ack": "We marked the deal as disputed. Kepil keeps the money until the operator decides.",
  "deal.disputed": "Kepil no. {id}: the deal is disputed. Kepil keeps the money until the operator decides.",
  "deal.released": "Kepil no. {id}: the payout was sent. Transaction: {txid}",
  "deal.refunded": "Kepil no. {id}: the money was returned. Transaction: {txid}",
  "deal.refunded_dust": "Kepil no. {id}: the deal is closed. Less arrived than the network fee, so there is nothing to return.",
  "deal.expired": "Kepil no. {id}: time ran out, the deal is closed.",
  "deal.custody_warning": "Testnet: coins have no real value. Kepil holds the money until the deal ends.",
  "deal.rate_limited": "Too many new deals. Try again in an hour.",
  "deal.list_empty": "No open deals. Start one: /deal",
  "deal.list_item": "Kepil no. {id}: {status}\n{pageLink}",
  "deal.cancel_ok": "No deal was created. Start again: /deal",
  "deal.expired_conversation": "That conversation timed out. Start again: /deal",
};

export const TEXTS: Record<"ru" | "en", Record<TextKey, string>> = { ru: RU, en: EN };

/** Kazakh falls back to Russian until the KK texts are written. */
export function t(lang: Lang, key: TextKey, vars: Record<string, string | number> = {}): string {
  const table = lang === "en" ? EN : RU;
  return table[key].replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/** "20.12.2026 20:00" in Asia/Almaty (UTC+5). */
export function fmtDateTime(sec: number): string {
  const d = new Date((sec + 5 * 3600) * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** "20.12.2026" in Asia/Almaty. */
export function fmtDate(sec: number): string { return fmtDateTime(sec).slice(0, 10); }

/** Telegram language_code → bot language. */
export function langFromCode(code: string | undefined | null, fallback: Lang): Lang {
  const c = (code ?? "").slice(0, 2).toLowerCase();
  return c === "ru" ? "ru" : c === "en" ? "en" : c === "kk" ? "kk" : fallback;
}
