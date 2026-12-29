import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../server/app'
import { hashPassword } from '@/core/auth'
import type { DeliveryQuoter } from '@/core/delivery'
import { memoryStore, firstSku, orderInput } from '../unit/helpers'

const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const quoter: DeliveryQuoter = { quote: async (p) => (p === 'cdek' ? { carrierCost: 590, daysMin: 4, daysMax: 5 } : p === 'cdek-door' ? { carrierCost: 845, daysMin: 5, daysMax: 6 } : null) }

let app: ReturnType<typeof createApp>
let store: ReturnType<typeof memoryStore>
beforeEach(async () => {
  store = memoryStore()
  app = createApp({ store, quoter, sessionSecret: 's', adminUser: 'admin', adminHash: await hashPassword('pw'), webhookSecret: 'w', paymentMode: 'sandbox', allowedOrigins: [], secureCookies: false })
})

describe('расчёт доставки', () => {
  it('отдаёт цену СДЭК с наценкой, остальное — по запасной таблице', async () => {
    const r = await app.request('/api/delivery/quote', json({ city: 'Новосибирск', items: [{ sku: firstSku, qty: 1 }] }))
    expect(r.status).toBe(200)
    const { options } = await r.json()
    const by = Object.fromEntries(options.map((o: { provider: string }) => [o.provider, o]))
    expect(by.cdek).toMatchObject({ price: 679, estimated: false, daysMin: 4 })
    expect(by['cdek-door'].price).toBe(972)
    expect(by.ozon).toBeUndefined() // Ozon скрыт
    expect(by.pickup.estimated).toBe(false)
  })
  it('заказ со скрытым способом доставки не принимается', async () => {
    const r = await app.request('/api/orders', json(orderInput({ delivery: { provider: 'ozon', city: 'Казань', address: 'ПВЗ' } })))
    expect(r.status).toBe(422)
    expect(store.orders).toHaveLength(0)
  })
  it('не раскрывает исходный тариф и наценку', async () => {
    const r = await app.request('/api/delivery/quote', json({ city: 'Новосибирск', items: [{ sku: firstSku, qty: 1 }] }))
    const text = await r.text()
    expect(text).not.toMatch(/carrierCost|markup|наценк/i)
    expect(text).not.toContain('590')
  })
  it('заказ хранит оба числа, а покупателю уходит только цена с наценкой', async () => {
    const r = await app.request('/api/orders', json(orderInput({ delivery: { provider: 'cdek', city: 'Новосибирск', address: 'ПВЗ NSK1' } })))
    const o = await r.json()
    expect(o.delivery.price).toBe(679)
    expect(o.delivery.carrierCost).toBeUndefined()
    expect(store.orders[0].delivery.carrierCost).toBe(590)
  })
  it('без города возвращает только самовывоз-таблицу без ошибок', async () => {
    const r = await app.request('/api/delivery/quote', json({ city: '', items: [{ sku: firstSku, qty: 1 }] }))
    expect(r.status).toBe(200)
  })
})
