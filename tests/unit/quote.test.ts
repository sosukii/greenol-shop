import { describe, expect, it } from 'vitest'
import { withMarkup, type DeliveryQuoter } from '@/core/delivery'
import { createOrder } from '@/core/orders'
import { memoryStore, orderInput } from './helpers'

describe('наценка на доставку', () => {
  it('+10% с округлением вверх до рубля, без ошибок плавающей точки', () => {
    expect(withMarkup(300)).toBe(330)
    expect(withMarkup(285)).toBe(314)
    expect(withMarkup(540)).toBe(594)
    expect(withMarkup(285.5)).toBe(315)
  })
})

describe('создание заказа с расчётом перевозчика', () => {
  const quoter = (cost: number | null): DeliveryQuoter => ({ quote: async () => (cost === null ? null : { carrierCost: cost, daysMin: 4, daysMax: 5 }) })

  it('цена доставки в заказе — тариф СДЭК плюс 10%, тариф хранится отдельно', async () => {
    const store = memoryStore()
    const o = await createOrder(store, orderInput(), new Date(), quoter(590))
    expect(o.delivery.price).toBe(649)
    expect(o.delivery.carrierCost).toBe(590)
    expect(o.delivery.estimated).toBe(false)
    expect(o.total).toBe(o.subtotal + 649)
  })
  it('если расчёт недоступен — запасная таблица, цена помечена ориентировочной', async () => {
    const o = await createOrder(memoryStore(), orderInput(), new Date(), quoter(null))
    expect(o.delivery.estimated).toBe(true)
    expect(o.delivery.carrierCost).toBeUndefined()
  })
  it('если расчёт упал с ошибкой — заказ всё равно создаётся', async () => {
    const boom: DeliveryQuoter = { quote: async () => { throw new Error('cdek down') } }
    const o = await createOrder(memoryStore(), orderInput(), new Date(), boom)
    expect(o.delivery.estimated).toBe(true)
  })
  it('самовывоз не считается через перевозчика', async () => {
    const o = await createOrder(memoryStore(), orderInput({ delivery: { provider: 'pickup', city: '', address: '' } }), new Date(), quoter(999))
    expect(o.delivery.carrierCost).toBeUndefined()
    expect(o.delivery.price).toBe(150)
  })
})
