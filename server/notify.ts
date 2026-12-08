// Уведомления менеджерам в Telegram о новом заказе и оплате.
// Персональные данные покупателя (имя, телефон, адрес) в Telegram НЕ отправляются: только номер заказа,
// сумма, способ и город доставки и ссылка на админку, где всё видно после входа.
import type { Order } from '../src/core/types'

export interface Notifier {
  orderCreated(o: Order): Promise<void>
  orderPaid(o: Order): Promise<void>
}

export interface TelegramConfig {
  token: string
  chatIds: string[]
  /** адрес витрины с админкой, например https://example.ru */
  adminUrl?: string
  fetchFn?: typeof fetch
}

const rub = (v: number) => `${v.toLocaleString('ru-RU')} ₽`

export function orderMessage(title: string, o: Order, adminUrl?: string) {
  const paid = o.payment.status === 'paid' ? 'оплачен' : o.payment.method === 'card' ? 'ожидает оплаты' : o.payment.method === 'invoice' ? 'по счёту' : 'наличными'
  return [
    `${title} ${o.number}`,
    `Сумма: ${rub(o.total)}, товаров: ${o.items.reduce((s, i) => s + i.qty, 0)}`,
    `Доставка: ${o.delivery.providerTitle}, ${o.delivery.city}`,
    `Оплата: ${paid}`,
    adminUrl ? `${adminUrl.replace(/\/$/, '')}/admin/order?id=${o.id}` : '',
  ].filter(Boolean).join('\n')
}

/** Отправить текст во все чаты; возвращает, сколько чатов приняли */
export async function sendTelegram(token: string, chatIds: string[], text: string, fetchFn: typeof fetch = fetch) {
  const results = await Promise.all(chatIds.map(async (chat_id) => {
    try {
      const r = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id, text }), signal: AbortSignal.timeout(8000),
      })
      if (!r.ok) console.error('[telegram] ответ', r.status)
      return r.ok
    } catch (e) {
      // адрес запроса содержит токен — в лог пишем только тип ошибки
      console.error('[telegram] не отправлено:', e instanceof Error ? e.name : 'error')
      return false
    }
  }))
  return results.filter(Boolean).length
}

export function telegramNotifier({ token, chatIds, adminUrl, fetchFn = fetch }: TelegramConfig): Notifier {
  const send = async (text: string) => { await sendTelegram(token, chatIds, text, fetchFn) }
  return {
    orderCreated: (o) => send(orderMessage('Новый заказ', o, adminUrl)),
    orderPaid: (o) => send(orderMessage('Оплачен заказ', o, adminUrl)),
  }
}

/** Из переменных окружения; без токена и чатов уведомления выключены */
export function notifierFromEnv(env: { TELEGRAM_BOT_TOKEN?: string; TELEGRAM_CHAT_IDS?: string; ADMIN_URL?: string }) {
  const chatIds = (env.TELEGRAM_CHAT_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return env.TELEGRAM_BOT_TOKEN && chatIds.length
    ? telegramNotifier({ token: env.TELEGRAM_BOT_TOKEN, chatIds, adminUrl: env.ADMIN_URL })
    : undefined
}
