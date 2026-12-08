import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../../server/app'
import { outboxNotifier, sqliteOutbox } from '../../server/outbox'
import { relayOnce } from '../../server/relay'
import { hashPassword } from '@/core/auth'
import { memoryStore, orderInput } from '../unit/helpers'

const SECRET = 'relay-secret'
const json = (b: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })

async function setup() {
  const outbox = sqliteOutbox(':memory:')
  const app = createApp({
    store: memoryStore(), notifier: outboxNotifier(outbox, 'https://shop.example'), relay: { outbox, secret: SECRET },
    sessionSecret: 's', adminUser: 'a', adminHash: await hashPassword('p'), webhookSecret: 'w', paymentMode: 'sandbox', allowedOrigins: [],
  })
  const order = await (await app.request('/api/orders', json(orderInput()))).json()
  return { app, outbox, order }
}
/** Запросы к магазину идут в приложение, запросы к Telegram — в заглушку */
const network = (app: Awaited<ReturnType<typeof setup>>['app'], telegram: (chat: string) => number) => {
  const sent: string[] = []
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if (url.startsWith('https://api.telegram.org/')) {
      const { chat_id, text } = JSON.parse(init!.body as string)
      const status = telegram(chat_id)
      if (status === 200) sent.push(`${chat_id}:${text.split('\n')[0]}`)
      return new Response('{}', { status })
    }
    return app.request(url.replace('https://shop.example', ''), init)
  }) as typeof fetch
  return { sent, fetchFn }
}
const cfg = (fetchFn: typeof fetch, chatIds = ['1']) => ({ source: 'https://shop.example', secret: SECRET, token: 't', chatIds, fetchFn })

describe('очередь уведомлений и пересылка', () => {
  it('без секрета очередь не отдаётся и не очищается', async () => {
    const { app, outbox } = await setup()
    expect((await app.request('/api/relay/pending')).status).toBe(401)
    expect((await app.request('/api/relay/pending', { headers: { Authorization: 'Bearer nope' } })).status).toBe(401)
    expect((await app.request('/api/relay/ack', json({ ids: [1] }))).status).toBe(401)
    expect(outbox.pending()).toHaveLength(1)
  })
  it('доставленное уведомление уходит один раз', async () => {
    const { app, order } = await setup()
    const { sent, fetchFn } = network(app, () => 200)
    await relayOnce(cfg(fetchFn))
    await relayOnce(cfg(fetchFn))
    expect(sent).toEqual([`1:Новый заказ ${order.number}`])
  })
  it('если Telegram не принял, уведомление остаётся в очереди', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app, outbox } = await setup()
    await relayOnce(cfg(network(app, () => 500).fetchFn))
    expect(outbox.pending()).toHaveLength(1)
    log.mockRestore()
  })
  it('один недоступный чат не заставляет слать повторы остальным', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app, outbox } = await setup()
    await relayOnce(cfg(network(app, (chat) => (chat === '2' ? 403 : 200)).fetchFn, ['1', '2']))
    expect(outbox.pending()).toHaveLength(0)
    log.mockRestore()
  })
})
