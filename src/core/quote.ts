import { deliveryProviders } from '@/config/site'
import { getOfferBySku } from '@/data/catalog'
import { estimateDelivery, withMarkup, type DeliveryEstimate, type DeliveryQuoter } from './delivery'
import { buildParcel } from './parcel'

/**
 * Варианты доставки для корзины: у СДЭК — реальный тариф (с наценкой, покупатель видит только итог),
 * у остальных и при сбое расчёта — запасная таблица с пометкой «ориентировочно».
 * Цены считаются на сервере по каталогу, из браузера берутся только sku и количество.
 */
export async function quoteAll(items: { sku: string; qty: number }[], city: string, quoter?: DeliveryQuoter): Promise<DeliveryEstimate[]> {
  const lines = items.flatMap((i) => {
    const qty = Math.floor(Number(i.qty))
    const found = getOfferBySku(String(i.sku))
    return found && qty >= 1 && qty <= 99 ? [{ slug: found.product.slug, qty }] : []
  })
  const count = Math.max(1, lines.reduce((s, l) => s + l.qty, 0))
  const parcel = buildParcel(lines)
  const out: DeliveryEstimate[] = []
  for (const p of deliveryProviders) {
    let est: DeliveryEstimate
    try { est = estimateDelivery(p.id, city, count) } catch { continue }
    if (quoter && !p.pickup && lines.length) {
      try {
        const q = await quoter.quote(p.id, city, parcel)
        if (q) est = { ...est, price: withMarkup(q.carrierCost), daysMin: q.daysMin, daysMax: q.daysMax, estimated: false }
      } catch { /* остаётся запасная таблица */ }
    }
    out.push(est)
  }
  return out
}
