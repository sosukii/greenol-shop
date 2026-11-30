import { describe, expect, it } from 'vitest'
import { createOrder } from '@/core/orders'
import { receiptDraft } from '@/core/integrations/receiptDraft'
import { shipmentDraft } from '@/core/integrations/shipmentDraft'
import { changeDelivery } from '@/core/shipping'
import { applyPaymentEvent } from '@/core/orders'
import { memoryStore, orderInput } from './helpers'

describe('черновики для интеграций', () => {
  it('чек сходится с суммой заказа; НДС 5 % «в том числе» считается как на действующем сайте', async () => {
    const o = await createOrder(memoryStore(), orderInput({ items: [{ sku: '1688_A', qty: 1 }] }))
    const r = receiptDraft(o, 5)
    expect(r.total).toBe(o.total)
    expect(r.lines.at(-1)!.kind).toBe('delivery')
    expect(r.vatIncluded).toBeCloseTo((o.total * 5) / 105, 2)
    expect(r.vatIncluded).toBeLessThan(r.total)
  })
  it('несходящаяся сумма — ошибка, а не неверный чек (например, после смены доставки у оплаченного заказа сумма не меняется)', async () => {
    const s = memoryStore()
    const o = await createOrder(s, orderInput())
    await applyPaymentEvent(s, o.id, 'paid')
    const changed = await changeDelivery(s, o.id, 'cdek-door', 'ул. Новая, 1', 'm')
    expect(receiptDraft(changed, 5).total).toBe(changed.total)
    expect(() => receiptDraft({ ...changed, total: changed.total + 1 }, 5)).toThrow('receipt-total-mismatch')
  })
  it('отправление: вес и габариты из каталога, проблемы перечисляются', async () => {
    const o = await createOrder(memoryStore(), orderInput())
    const d = shipmentDraft(o)
    expect(d.parcel.weightG).toBeGreaterThan(0)
    expect(d.recipient.phone).toBe(o.customer.phone)
    const bad = shipmentDraft({ ...o, delivery: { ...o.delivery, address: '' } })
    expect(bad.problems.length).toBeGreaterThan(0)
  })
})
