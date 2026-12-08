// Пересылка уведомлений: забрать очередь у сервера магазина, отправить в Telegram, подтвердить доставленное.
import { sendTelegram } from './notify'

export interface RelayConfig {
  /** адрес сервера магазина */
  source: string
  secret: string
  token: string
  chatIds: string[]
  fetchFn?: typeof fetch
}

export async function relayOnce({ source, secret, token, chatIds, fetchFn = fetch }: RelayConfig) {
  const base = `${source.replace(/\/$/, '')}/api/relay`
  const auth = { Authorization: `Bearer ${secret}` }
  const res = await fetchFn(`${base}/pending`, { headers: auth, signal: AbortSignal.timeout(10_000) })
  if (!res.ok) return console.error('[relay] сервер магазина ответил', res.status)
  const { messages } = (await res.json()) as { messages: { id: number; text: string }[] }
  const done: number[] = []
  for (const m of messages) {
    // хотя бы один получатель принял — не шлём повторы остальным
    if ((await sendTelegram(token, chatIds, m.text, fetchFn)) > 0) done.push(m.id)
  }
  if (done.length) {
    await fetchFn(`${base}/ack`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: done }), signal: AbortSignal.timeout(10_000) })
  }
}
