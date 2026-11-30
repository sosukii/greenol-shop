// Параметры посылки для расчёта доставки. Источник весов и габаритов — действующий магазин
// (src/data/shipping.json). Чего там нет, не выдумываем: помечаем расчёт неполным.
import raw from '../data/shipping.json'

export interface ShippingInfo { weightG: number | null; sizeCm: number[] | null; unitsToConfirm?: boolean }
export const shippingData = raw as Record<string, ShippingInfo>

export interface Parcel {
  weightG: number
  /** длина, ширина, высота в см; null — хотя бы у одного товара нет габаритов */
  sizeCm: [number, number, number] | null
  /** slug товаров без веса или габаритов — менеджеру нужно уточнить вручную */
  missing: string[]
}

/**
 * Простое правило упаковки до уточнения у Макса: товары складываются стопкой.
 * Длина и ширина — по самому крупному, высота — сумма меньших сторон. Это оценка сверху.
 */
export function buildParcel(items: { slug: string; qty: number }[], data: Record<string, ShippingInfo> = shippingData): Parcel {
  let weightG = 0
  let length = 0
  let width = 0
  let height = 0
  let sizeKnown = true
  const missing = new Set<string>()
  for (const { slug, qty } of items) {
    const info = data[slug]
    if (info?.weightG) weightG += info.weightG * qty
    else missing.add(slug)
    if (info?.sizeCm) {
      const [a, b, c] = [...info.sizeCm].sort((x, y) => y - x)
      length = Math.max(length, a)
      width = Math.max(width, b)
      height += c * qty
    } else {
      sizeKnown = false
      missing.add(slug)
    }
  }
  const up = Math.ceil
  return { weightG, sizeCm: sizeKnown && items.length ? [up(length), up(width), up(height)] : null, missing: [...missing] }
}
