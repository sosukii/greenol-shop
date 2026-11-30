// Содержимое кассового чека в нейтральном виде (до преобразования в формат API кассы).
// Ставка НДС передаётся явно: на действующем сайте указано 5 %, подтверждение — у бухгалтера.
// Коды маркировки «Честный знак» для масел и антифриза добавляются при отгрузке (здесь пока пусто).
import type { Order } from '../types'

export interface ReceiptLine { name: string; price: number; qty: number; sum: number; kind: 'product' | 'delivery'; markingCodes: string[] }

export function receiptDraft(order: Order, vatPercent: number) {
  const lines: ReceiptLine[] = order.items.map((i) => ({
    name: i.label ? `${i.title}, ${i.label}` : i.title, price: i.price, qty: i.qty, sum: i.price * i.qty, kind: 'product', markingCodes: [],
  }))
  if (order.delivery.price > 0) lines.push({ name: `Доставка: ${order.delivery.providerTitle}`, price: order.delivery.price, qty: 1, sum: order.delivery.price, kind: 'delivery', markingCodes: [] })
  const total = lines.reduce((s, l) => s + l.sum, 0)
  if (total !== order.total) throw new Error('receipt-total-mismatch')
  // НДС «в том числе», в копейках, чтобы не накапливать ошибку округления
  const vat = Math.round((total * 100 * vatPercent) / (100 + vatPercent)) / 100
  return { orderNumber: order.number, contact: order.customer.email || order.customer.phone, lines, total, vatPercent, vatIncluded: vat }
}
