import { deliveryProviders } from '@/config/site'
import type { Parcel } from './parcel'

export interface DeliveryEstimate {
  provider: string
  providerTitle: string
  price: number
  daysMin: number
  daysMax: number
  /** true — стоимость ориентировочная (запасная таблица), окончательную подтверждает менеджер */
  estimated: boolean
}

/**
 * Адаптер расчёта доставки. Сейчас — тарифная таблица из конфигурации;
 * реальные провайдеры (СДЭК/Ozon) подключаются заменой этой функции на серверный вызов API.
 */
export function estimateDelivery(providerId: string, city: string, itemsCount: number): DeliveryEstimate {
  const p = deliveryProviders.find((x) => x.id === providerId)
  if (!p) throw new Error('unknown-provider')
  if (!city.trim() && !p.pickup) throw new Error('city-required')
  return { provider: p.id, providerTitle: p.title, price: p.base + p.perItem * Math.max(0, itemsCount - 1), daysMin: p.daysMin, daysMax: p.daysMax, estimated: !p.pickup }
}

/**
 * Наценка на доставку: тариф службы + 15% на издержки (служба часто пересчитывает цену вверх уже в пути).
 * Покупатель видит только итог. Целочисленная арифметика, чтобы 300 × 1,15 не округлилось вверх из-за погрешности дроби.
 */
export const withMarkup = (carrierCost: number) => Math.ceil(Math.round(carrierCost * 115) / 100)

/** Ответ службы доставки по одной посылке */
export interface Quote { carrierCost: number; daysMin: number; daysMax: number }

/** Расчёт у реальной службы. null — способ не обслуживается или расчёт невозможен (тогда запасная таблица) */
export interface DeliveryQuoter {
  quote(provider: string, city: string, parcel: Parcel): Promise<Quote | null>
}
