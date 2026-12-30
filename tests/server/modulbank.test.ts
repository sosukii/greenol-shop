import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, type AppConfig } from '../../server/app'
import { MODULBANK_PAY_URL, modulbankFromEnv, paymentForm, sign, type ModulbankConfig } from '../../server/modulbank'
import { hashPassword } from '@/core/auth'
import { memoryStore, orderInput } from '../unit/helpers'

const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const form = (body: Record<string, string>) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() })
const bank: ModulbankConfig = { merchant: 'm1', secret: 'secret1', sno: 'usn_income_outcome', siteUrl: 'https://shop.test' }

let store: ReturnType<typeof memoryStore>
let paid: ReturnType<typeof vi.fn<() => Promise<void>>>
const make = async (over: Partial<AppConfig> = {}) => createApp({
  store, modulbank: bank, sessionSecret: 's', adminUser: 'admin', adminHash: await hashPassword('pw'), webhookSecret: 'w',
  paymentMode: 'sandbox', allowedOrigins: [], secureCookies: false,
  notifier: { orderCreated: async () => {}, orderPaid: paid }, ...over,
})
let app: Awaited<ReturnType<typeof make>>
beforeEach(async () => { store = memoryStore(); paid = vi.fn(async () => {}); app = await make() })

const newOrder = async (over = {}) => (await app.request('/api/orders', json(orderInput(over)))).json()
const pay = (id: string) => app.request(`/api/orders/${id}/pay`, json({}))
const callback = async (o: { id: string; total: number }, over: Record<string, string> = {}, secret = 'secret1') => {
  const body: Record<string, string> = { merchant: 'm1', order_id: o.id, amount: `${o.total}.00`, currency: 'RUB', testing: '1', state: 'COMPLETE', transaction_id: 't1', ...over }
  body.signature = await sign(body, secret)
  return app.request('/api/payments/modulbank', form(body))
}

describe('подпись Модульбанка', () => {
  it('совпадает с эталоном из модуля банка: пустые поля и signature не участвуют', async () => {
    const p = { merchant: 'm1', amount: '1515.00', order_id: 'abc', description: 'Заказ № GR-01001', testing: '1', empty: '', signature: 'zzz' }
    expect(await sign(p, 'secret1')).toBe('fae243dc0ce3b699f22b809f47e65a6a0a5497e2')
  })
})

describe('начало оплаты', () => {
  it('отдаёт подписанную форму в тестовом режиме с суммой заказа', async () => {
    const o = await newOrder()
    const r = await pay(o.id)
    expect(r.status).toBe(200)
    const { url, fields } = await r.json()
    expect(url).toBe('https://pay.modulbank.ru/pay')
    expect(fields).toMatchObject({ merchant: 'm1', testing: '1', currency: 'RUB', order_id: o.id, amount: `${o.total}.00`, success_url: `https://shop.test/order?id=${o.id}`, callback_url: 'https://shop.test/api/payments/modulbank' })
    expect(fields.signature).toBe(await sign(fields, 'secret1'))
    expect(JSON.stringify(fields)).not.toContain('secret1')
  })
  it('без кода НДС чек не передаётся', async () => {
    const { fields } = await (await pay((await newOrder()).id)).json()
    expect(fields.receipt_items).toBeUndefined()
  })
  it('с кодом НДС чек сходится с суммой заказа, доставка отдельной строкой', async () => {
    app = await make({ modulbank: { ...bank, vat: 'vatX' } })
    const o = await newOrder()
    const { fields } = await (await pay(o.id)).json()
    const items = JSON.parse(fields.receipt_items)
    expect(items.reduce((s: number, i: { price: number; quantity: number }) => s + i.price * i.quantity, 0)).toBe(o.total)
    expect(items.at(-1)).toMatchObject({ payment_object: 'service', price: o.delivery.price, vat: 'vatX', sno: 'usn_income_outcome', payment_method: 'full_prepayment' })
    expect(fields.receipt_contact).toBeTruthy()
  })
  it('в боевом режиме без кода НДС оплата не запускается: без чека принимать деньги нельзя', async () => {
    app = await make({ paymentMode: 'live' })
    expect((await pay((await newOrder()).id)).status).toBe(503)
  })
  it('после неудачи заказ снова ждёт оплату, оплаченный повторно не оплачивается', async () => {
    const o = await newOrder()
    await callback(o, { state: 'FAILED' })
    expect((await pay(o.id)).status).toBe(200)
    expect(store.orders[0].payment.status).toBe('pending')
    await callback(o)
    expect((await pay(o.id)).status).toBe(409)
  })
  it('заказ по счёту через банк не оплачивается', async () => {
    expect((await pay((await newOrder({ paymentMethod: 'invoice' })).id)).status).toBe(409)
  })
})

describe('уведомление банка об оплате', () => {
  it('верная подпись помечает заказ оплаченным один раз', async () => {
    const o = await newOrder()
    const r = await callback(o)
    expect(r.status).toBe(200)
    expect(await r.text()).toBe(`OK${o.id}`)
    await callback(o)
    expect(store.orders[0].payment.status).toBe('paid')
    expect(paid).toHaveBeenCalledTimes(1)
  })
  it.each([
    ['чужая подпись', {}, 'другой'],
    ['другая сумма', { amount: '1.00' }, 'secret1'],
    ['другой магазин', { merchant: 'm2' }, 'secret1'],
    ['боевое уведомление в тестовом режиме', { testing: '0' }, 'secret1'],
  ])('%s: заказ не оплачен', async (_n, over, secret) => {
    const o = await newOrder()
    const r = await callback(o, over, secret)
    expect(r.status).toBeGreaterThanOrEqual(400)
    expect(store.orders[0].payment.status).toBe('pending')
  })
  it('имитация оплаты выключена, когда подключён банк', async () => {
    const o = await newOrder()
    expect((await app.request(`/api/payments/sandbox/${o.id}/paid`, json({}))).status).toBe(403)
  })
})

describe('без ключей банка', () => {
  it('сайт сообщает, что шлюза нет', async () => {
    app = await make({ modulbank: undefined })
    expect(await (await app.request('/api/payments/config')).json()).toEqual({ gateway: null })
    expect((await pay((await newOrder()).id)).status).toBe(404)
  })
})

describe('адрес платёжной страницы', () => {
  it('без черты на конце, как у действующего магазина', () => {
    expect(MODULBANK_PAY_URL).toBe('https://pay.modulbank.ru/pay')
  })
})

describe('тестовый ключ и адрес для банка', () => {
  const env = { MODULBANK_MERCHANT: 'm', MODULBANK_SECRET: 'live', MODULBANK_TEST_SECRET: 'test', SITE_URL: 'https://1.2.3.4.sslip.io' }
  const order = { id: 'o1', number: 'GR-1', total: 10, customer: { name: 'Т', phone: '+79990000000' }, items: [], delivery: { price: 0 } } as never

  it('тестовый платёж подписывается тестовым ключом, боевой — боевым', async () => {
    const cfg = modulbankFromEnv(env)!
    const t = (await paymentForm(cfg, order, true)).fields
    expect(t.signature).toBe(await sign(t, 'test'))
    const live = (await paymentForm(cfg, order, false)).fields
    expect(live.signature).toBe(await sign(live, 'live'))
  })

  it('PAYMENT_SITE_URL заменяет адрес, который уходит в банк', async () => {
    const cfg = modulbankFromEnv({ ...env, PAYMENT_SITE_URL: 'https://1-2-3-4.sslip.io/' })!
    const { fields } = await paymentForm(cfg, order, true)
    expect(fields.callback_url).toBe('https://1-2-3-4.sslip.io/api/payments/modulbank')
    expect(fields.success_url).toBe('https://1-2-3-4.sslip.io/order?id=o1')
  })
})
