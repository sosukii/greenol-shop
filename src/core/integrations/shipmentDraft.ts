// Всё, что понадобится службе доставки для создания отправления, в нейтральном виде.
// Это НЕ формат API СДЭК: соответствие полей их API делается в отдельном адаптере
// после сверки с официальной документацией и проверки на тестовом контуре.
import { getOfferBySku } from '../../data/catalog'
import { buildParcel } from '../parcel'
import type { Order } from '../types'

export function shipmentDraft(order: Order) {
  const parcel = buildParcel(order.items.map((i) => ({ slug: getOfferBySku(i.sku)?.product.slug ?? i.sku, qty: i.qty })))
  const problems: string[] = []
  if (parcel.missing.length) problems.push(`Нет веса или габаритов: ${parcel.missing.join(', ')}`)
  if (!order.delivery.city.trim() || !order.delivery.address.trim()) problems.push('Не заполнен город или адрес')
  return {
    number: order.number,
    method: order.delivery.provider,
    recipient: { name: order.customer.name, phone: order.customer.phone, email: order.customer.email },
    destination: { city: order.delivery.city, address: order.delivery.address },
    parcel,
    items: order.items.map((i) => ({ sku: i.sku, name: i.title, qty: i.qty, price: i.price })),
    paidOnline: order.payment.status === 'paid',
    /** пусто — черновик можно передавать; иначе менеджер должен дополнить данные */
    problems,
  }
}
