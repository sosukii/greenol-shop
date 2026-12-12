// Флоу менеджера: проверить заказ → (при необходимости) сменить доставку → одобрить → передать в службу доставки.
// Служба доставки скрыта за интерфейсом Carrier: сейчас это тестовая заглушка, настоящие СДЭК/Ozon
// подключаются отдельными реализациями, когда будут ключи.
import { PICKUP_ADDRESS, isPickup, paymentAllowed } from '@/config/site'
import { getOfferBySku } from '@/data/catalog'
import { estimateDelivery, withMarkup, type DeliveryEstimate, type DeliveryQuoter } from './delivery'
import { buildParcel } from './parcel'
import type { Store } from './orders'
import { ValidationError, type Order } from './types'
import { clean } from './validation'

export interface Carrier {
  createShipment(order: Order): Promise<{ trackNumber: string; externalId?: string; test: boolean }>
}

/** Тестовый перевозчик: наружу ничего не отправляет, трек помечен TEST */
export const testCarrier: Carrier = {
  createShipment: async (o) => ({ trackNumber: `TEST-${o.number}`, test: true }),
}

const now = () => new Date().toISOString()
const fail = (field: string, message: string) => new ValidationError({ [field]: message })

async function load(store: Store, id: string) {
  const o = (await store.listOrders()).find((x) => x.id === id)
  if (!o) throw new Error('not-found')
  return o
}
async function save(store: Store, o: Order) {
  o.updatedAt = now()
  await store.saveOrder(o)
  return o
}
function assertOpen(o: Order) {
  if (o.status === 'cancelled') throw fail('shipment', 'Заказ отменён')
  if (o.status === 'completed') throw fail('shipment', 'Заказ уже выполнен')
  if (o.shipment) throw fail('shipment', 'Заказ уже передан в доставку')
}

const rub = (v: number) => `${v} ₽`

/**
 * Смена способа доставки до передачи. У оплаченного заказа сумму молча не меняем:
 * записываем новую стоимость и разницу, чтобы менеджер согласовал её с покупателем.
 */
export async function changeDelivery(store: Store, id: string, provider: string, address: string, by: string, quoter?: DeliveryQuoter) {
  const o = await load(store, id)
  assertOpen(o)
  if (!paymentAllowed(o.payment.method, provider)) throw fail('provider', 'Заказ с оплатой наличными можно выдать только самовывозом')
  let est: DeliveryEstimate
  try { est = estimateDelivery(provider, o.delivery.city, o.items.reduce((s, i) => s + i.qty, 0)) } catch { throw fail('provider', 'Неизвестный способ доставки') }
  let carrierCost: number | undefined
  if (quoter && !isPickup(provider)) {
    try {
      const parcel = buildParcel(o.items.flatMap((i) => { const f = getOfferBySku(i.sku); return f ? [{ slug: f.product.slug, qty: i.qty }] : [] }))
      const q = await quoter.quote(provider, o.delivery.city, parcel)
      if (q) { carrierCost = q.carrierCost; est = { ...est, price: withMarkup(q.carrierCost), daysMin: q.daysMin, daysMax: q.daysMax, estimated: false } }
    } catch { /* остаётся запасная таблица */ }
  }
  const nextAddress = isPickup(provider) ? PICKUP_ADDRESS : clean(address, 250)
  if (!nextAddress) throw fail('address', 'Укажите адрес или пункт выдачи')
  const before = o.delivery.providerTitle
  const paid = o.payment.status === 'paid'
  const diff = est.price - o.delivery.price
  const note = paid
    ? `Заказ оплачен, сумма не изменена. Новая доставка ≈ ${rub(est.price)}, оплачено за доставку ${rub(o.delivery.price)}, разница ${diff > 0 ? '+' : ''}${rub(diff)}: согласуйте с покупателем`
    : `Стоимость доставки: ${rub(o.delivery.price)} → ${rub(est.price)}`
  Object.assign(o.delivery, { provider: est.provider, providerTitle: est.providerTitle, address: nextAddress, daysMin: est.daysMin, daysMax: est.daysMax, estimated: est.estimated, carrierCost })
  if (paid) o.delivery.newCost = est.price === o.delivery.price ? undefined : est.price
  else {
    o.delivery.price = est.price
    o.total = o.subtotal + est.price
  }
  o.history.push({ at: now(), by, action: `Доставка: ${before} → ${est.providerTitle}`, note })
  return save(store, o)
}

// защита от двойного нажатия: пока идёт передача заказа, повторный вызов отклоняется
const inFlight = new Set<string>()

export interface ApproveOptions { allowUnpaid?: boolean; reason?: string }

export async function approveAndShip(store: Store, id: string, by: string, carrier: Carrier, opts: ApproveOptions = {}) {
  if (inFlight.has(id)) throw fail('shipment', 'Передача уже выполняется')
  inFlight.add(id)
  try {
    const o = await load(store, id)
    assertOpen(o)
    const unpaid = o.payment.status !== 'paid'
    if (unpaid && !opts.allowUnpaid) throw fail('payment', 'Заказ не оплачен. Чтобы передать его без оплаты, подтвердите это и укажите причину')
    if (unpaid && !opts.reason?.trim()) throw fail('reason', 'Укажите причину передачи без оплаты')
    const pickup = isPickup(o.delivery.provider)
    let result = { trackNumber: '', test: false } as { trackNumber: string; externalId?: string; test: boolean }
    if (!pickup) {
      try {
        result = await carrier.createShipment(o)
      } catch (e) {
        o.history.push({ at: now(), by, action: 'Ошибка передачи в доставку', note: e instanceof Error ? e.message.slice(0, 200) : undefined })
        await save(store, o)
        throw fail('shipment', 'Служба доставки не приняла заказ. Подробности в истории заказа')
      }
    }
    o.shipment = { ...result, pickup, provider: o.delivery.provider, createdAt: now(), by }
    const what = pickup ? 'ожидает самовывоза' : `передан в «${o.delivery.providerTitle}»${result.test ? ' (тестовый режим)' : ''}`
    o.history.push({ at: now(), by, action: `Одобрен менеджером, ${what}`, note: unpaid ? `Без оплаты: ${opts.reason!.trim()}` : undefined })
    if (o.status === 'new') o.status = 'confirmed'
    return await save(store, o)
  } finally {
    inFlight.delete(id)
  }
}

/** Трек-номер можно вписать или поправить вручную */
export async function setTrackNumber(store: Store, id: string, track: string, by: string) {
  const o = await load(store, id)
  if (!o.shipment) throw fail('track', 'Сначала передайте заказ в доставку')
  const value = clean(track, 80)
  if (!value) throw fail('track', 'Укажите трек-номер')
  o.history.push({ at: now(), by, action: `Трек-номер: ${o.shipment.trackNumber || '—'} → ${value}` })
  o.shipment.trackNumber = value
  o.shipment.test = false
  return save(store, o)
}
