import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../../server/app'
import { notifierFromEnv, orderMessage, telegramNotifier } from '../../server/notify'
import { createOrder } from '@/core/orders'
import { hashPassword } from '@/core/auth'
import { memoryStore, orderInput } from '../unit/helpers'

const json = (b: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })

describe('Telegram-уведомления', () => {
  it('в сообщении нет имени, телефона и адреса покупателя', async () => {
    const o = await createOrder(memoryStore(), orderInput())
    const text = orderMessage('Новый заказ', o, 'https://shop.example/')
    expect(text).toContain(o.number)
    expect(text).toContain(`https://shop.example/admin/order?id=${o.id}`)
    for (const secret of [o.customer.name, o.customer.phone, o.delivery.address]) expect(text).not.toContain(secret)
  })
  it('сбой Telegram не бросает исключение и не выводит токен в лог', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const n = telegramNotifier({ token: 'SECRET123', chatIds: ['1'], fetchFn: (async () => { throw new Error('https://api.telegram.org/botSECRET123') }) as typeof fetch })
    await expect(n.orderCreated(await createOrder(memoryStore(), orderInput()))).resolves.toBeUndefined()
    expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET123')
    log.mockRestore()
  })
  it('без настроек уведомления выключены', () => {
    expect(notifierFromEnv({})).toBeUndefined()
    expect(notifierFromEnv({ TELEGRAM_BOT_TOKEN: 'x' })).toBeUndefined()
  })
  it('по одному уведомлению на новый заказ и на оплату; повторы не дублируют', async () => {
    const notifier = { orderCreated: vi.fn(async () => {}), orderPaid: vi.fn(async () => { throw new Error('boom') }) }
    const app = createApp({ store: memoryStore(), notifier, sessionSecret: 's', adminUser: 'a', adminHash: await hashPassword('p'), webhookSecret: 'w', paymentMode: 'sandbox', allowedOrigins: [] })
    const input = orderInput()
    const o = await (await app.request('/api/orders', json(input))).json()
    await app.request('/api/orders', json(input))
    expect(notifier.orderCreated).toHaveBeenCalledTimes(1)
    const paid = await app.request(`/api/payments/sandbox/${o.id}/paid`, json({}))
    expect(paid.status).toBe(200) // ошибка уведомления не ломает оплату
    await app.request(`/api/payments/sandbox/${o.id}/paid`, json({}))
    expect(notifier.orderPaid).toHaveBeenCalledTimes(1)
  })
})
