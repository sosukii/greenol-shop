// Показывает chat id тех, кто написал боту (/start). Токен берётся из переменной окружения и никуда не выводится:
//   read -s TELEGRAM_BOT_TOKEN && export TELEGRAM_BOT_TOKEN && node scripts/telegram-chats.mjs
const token = process.env.TELEGRAM_BOT_TOKEN
if (!token) throw new Error('Задайте TELEGRAM_BOT_TOKEN')
const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`)
const data = await res.json()
if (!data.ok) { console.error('Telegram ответил ошибкой:', data.description); process.exit(1) }
const chats = new Map()
for (const u of data.result) {
  const c = u.message?.chat
  if (c) chats.set(c.id, [c.first_name, c.last_name, c.username && '@' + c.username, c.title].filter(Boolean).join(' '))
}
if (!chats.size) console.log('Сообщений нет. Пусть менеджер откроет бота и нажмёт «Старт», затем запустите ещё раз.')
for (const [id, name] of chats) console.log(id, name)
