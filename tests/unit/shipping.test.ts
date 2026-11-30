import { describe, expect, it } from 'vitest'
import { applyPaymentEvent, createOrder, setOrderStatus } from '@/core/orders'
import { approveAndShip, changeDelivery, setTrackNumber, testCarrier, type Carrier } from '@/core/shipping'
import { memoryStore, orderInput } from './helpers'

async function setup(paid = true) {
  const s = memoryStore()
  const o = await createOrder(s, orderInput())
  if (paid) await applyPaymentEvent(s, o.id, 'paid')
  return { s, id: o.id }
}

describe('флоу менеджера', () => {
  it('оплаченный заказ одобряется и передаётся; тестовый перевозчик помечен', async () => {
    const { s, id } = await setup()
    const o = await approveAndShip(s, id, 'manager', testCarrier)
    expect(o.status).toBe('confirmed')
    expect(o.shipment).toMatchObject({ test: true, trackNumber: `TEST-${o.number}` })
    expect(o.history.at(-1)!.action).toContain('тестовый режим')
  })
  it('повторная и одновременная передача невозможны', async () => {
    const { s, id } = await setup()
    let calls = 0
    const slow: Carrier = { createShipment: async () => { calls++; await new Promise((r) => setTimeout(r, 10)); return { trackNumber: 'X', test: true } } }
    const results = await Promise.allSettled([approveAndShip(s, id, 'm', slow), approveAndShip(s, id, 'm', slow)])
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    await expect(approveAndShip(s, id, 'm', slow)).rejects.toThrow()
    expect(calls).toBe(1)
  })
  it('неоплаченный — только с явным разрешением и причиной', async () => {
    const { s, id } = await setup(false)
    await expect(approveAndShip(s, id, 'm', testCarrier)).rejects.toMatchObject({ fields: { payment: expect.any(String) } })
    await expect(approveAndShip(s, id, 'm', testCarrier, { allowUnpaid: true })).rejects.toMatchObject({ fields: { reason: expect.any(String) } })
    const o = await approveAndShip(s, id, 'm', testCarrier, { allowUnpaid: true, reason: 'Постоянный клиент' })
    expect(o.history.at(-1)!.note).toContain('Постоянный клиент')
  })
  it('отменённый заказ не передаётся', async () => {
    const { s, id } = await setup()
    await setOrderStatus(s, id, 'cancelled', 'm')
    await expect(approveAndShip(s, id, 'm', testCarrier)).rejects.toThrow()
  })
  it('ошибка службы доставки не помечает заказ переданным и видна в истории', async () => {
    const { s, id } = await setup()
    const broken: Carrier = { createShipment: async () => { throw new Error('нет связи') } }
    await expect(approveAndShip(s, id, 'm', broken)).rejects.toMatchObject({ fields: { shipment: expect.any(String) } })
    const o = (await s.listOrders())[0]
    expect(o.shipment).toBeUndefined()
    expect(o.history.at(-1)).toMatchObject({ action: 'Ошибка передачи в доставку', note: 'нет связи' })
    await expect(approveAndShip(s, id, 'm', testCarrier)).resolves.toBeTruthy() // можно повторить
  })
  it('смена доставки: неоплаченному пересчитывает сумму, оплаченному — нет, а показывает разницу', async () => {
    const a = await setup(false)
    const before = (await a.s.listOrders())[0].total
    const changed = await changeDelivery(a.s, a.id, 'cdek-door', 'ул. Новая, 1', 'm')
    expect(changed.total).toBeGreaterThan(before)
    const b = await setup(true)
    const paidBefore = (await b.s.listOrders())[0].total
    const p = await changeDelivery(b.s, b.id, 'cdek-door', 'ул. Новая, 1', 'm')
    expect(p.total).toBe(paidBefore)
    expect(p.delivery.newCost).toBeGreaterThan(p.delivery.price)
    expect(p.history.at(-1)!.note).toContain('согласуйте')
  })
  it('самовывоз не вызывает службу доставки; после передачи доставку менять нельзя; трек вписывается вручную', async () => {
    const { s, id } = await setup()
    await changeDelivery(s, id, 'pickup', '', 'm')
    const o = await approveAndShip(s, id, 'm', { createShipment: async () => { throw new Error('не должен вызываться') } })
    expect(o.shipment).toMatchObject({ pickup: true, trackNumber: '' })
    await expect(changeDelivery(s, id, 'cdek', 'а', 'm')).rejects.toThrow()
    expect((await setTrackNumber(s, id, ' 1234567 ', 'm')).shipment!.trackNumber).toBe('1234567')
  })
})
