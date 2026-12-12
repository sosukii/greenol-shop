// Клиент API СДЭК v2: токен, поиск города, расчёт тарифов, пункты выдачи.
// Работает и на Node, и на Cloudflare Workers (только fetch). Ключи наружу не попадают: ни в логи, ни в ошибки.
import type { DeliveryQuoter, Quote } from '../src/core/delivery'
import type { Parcel } from '../src/core/parcel'

export interface CdekClient {
  cityCode(name: string): Promise<number | null>
  /** цена тарифа С НДС — столько СДЭК реально возьмёт; null, если тариф по маршруту недоступен */
  tariff(tariffCode: number, fromCode: number, toCode: number, parcel: Parcel): Promise<Quote | null>
  /** откуда отправляем: код города склада */
  fromCode(): Promise<number | null>
  pickupPoints(cityCode: number): Promise<{ code: string; name: string; address: string; workTime: string }[]>
}

export interface CdekOptions {
  account: string
  secure: string
  /** город склада отправки (по названию) */
  fromCity?: string
  fetchFn?: typeof fetch
  base?: string
}

const TTL = { quote: 10 * 60_000, city: 24 * 3600_000, pvz: 30 * 60_000 }

function ttlCache<T>() {
  const m = new Map<string, { at: number; v: T }>()
  return {
    get: (k: string, ttl: number) => { const e = m.get(k); return e && Date.now() - e.at < ttl ? e.v : undefined },
    set: (k: string, v: T) => { if (m.size > 2000) m.clear(); m.set(k, { at: Date.now(), v }) },
  }
}

export function createCdekClient(o: CdekOptions): CdekClient {
  const base = o.base ?? 'https://api.cdek.ru/v2'
  const f = o.fetchFn ?? fetch
  const fromCity = o.fromCity ?? 'Москва'
  let token: { p: Promise<string>; until: number } | undefined
  const cities = ttlCache<number | null>()
  const quotes = ttlCache<Quote | null>()
  const points = ttlCache<{ code: string; name: string; address: string; workTime: string }[]>()

  // одно обращение за токеном даже при параллельных запросах
  function auth(): Promise<string> {
    if (token && Date.now() < token.until) return token.p
    const holder = { p: undefined as unknown as Promise<string>, until: Date.now() + 30_000 }
    holder.p = (async () => {
      const r = await f(`${base}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: o.account, client_secret: o.secure }),
      })
      const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number }
      if (!r.ok || !j.access_token) { token = undefined; throw new Error(`cdek-auth-${r.status}`) }
      holder.until = Date.now() + Math.max(60, (j.expires_in ?? 3600) - 60) * 1000
      return j.access_token
    })()
    token = holder
    return holder.p
  }
  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const r = await f(base + path, { ...init, headers: { Authorization: `Bearer ${await auth()}`, 'Content-Type': 'application/json' } })
    if (!r.ok) throw new Error(`cdek-${r.status}`)
    return r.json() as Promise<T>
  }

  async function cityCode(name: string) {
    const key = name.trim().toLowerCase()
    if (!key) return null
    const hit = cities.get(key, TTL.city)
    if (hit !== undefined) return hit
    const list = await call<{ code: number; city: string }[]>(`/location/cities?country_codes=RU&size=5&city=${encodeURIComponent(name.trim())}`)
    const best = list.find((c) => c.city.toLowerCase() === key) ?? list[0]
    const code = best?.code ?? null
    cities.set(key, code)
    return code
  }

  return {
    cityCode,
    fromCode: () => cityCode(fromCity),
    async tariff(tariffCode, fromCode, toCode, parcel) {
      const pkg = { weight: parcel.weightG, ...(parcel.sizeCm && { length: parcel.sizeCm[0], width: parcel.sizeCm[1], height: parcel.sizeCm[2] }) }
      const key = [tariffCode, fromCode, toCode, pkg.weight, parcel.sizeCm?.join('x')].join('|')
      const hit = quotes.get(key, TTL.quote)
      if (hit !== undefined) return hit
      // не tarifflist: тот отдаёт только delivery_sum без НДС, а total_sum есть в расчёте одного тарифа
      const t = await call<{ total_sum?: number; period_min?: number; period_max?: number; errors?: unknown[] }>('/calculator/tariff', {
        method: 'POST',
        body: JSON.stringify({ type: 1, currency: 1, lang: 'rus', tariff_code: tariffCode, from_location: { code: fromCode }, to_location: { code: toCode }, packages: [pkg] }),
      })
      const q = t.total_sum && !t.errors?.length ? { carrierCost: t.total_sum, daysMin: t.period_min ?? 1, daysMax: t.period_max ?? t.period_min ?? 1 } : null
      quotes.set(key, q)
      return q
    },
    async pickupPoints(code) {
      const key = String(code)
      const hit = points.get(key, TTL.pvz)
      if (hit) return hit
      const list = await call<{ code: string; name: string; work_time?: string; location?: { address_full?: string; address?: string } }[]>(`/deliverypoints?city_code=${code}&type=PVZ&size=1000`)
      const out = list.map((p) => ({ code: p.code, name: p.name, address: p.location?.address_full ?? p.location?.address ?? '', workTime: p.work_time ?? '' }))
      points.set(key, out)
      return out
    },
  }
}

/** Способы доставки магазина → тарифы СДЭК (склад — это самостоятельная сдача отправления в офисе СДЭК) */
export const CDEK_TARIFF: Record<string, number> = {
  cdek: 136, // Посылка склад-склад (пункт выдачи)
  'cdek-door': 137, // Посылка склад-дверь (курьер)
  'cdek-express': 62, // Магистральный экспресс склад-склад
}

export function cdekQuoter(client: CdekClient): DeliveryQuoter {
  return {
    async quote(provider, city, parcel) {
      const tariff = CDEK_TARIFF[provider]
      // нет веса — считать нечем, пусть цену подтвердит менеджер
      if (!tariff || !parcel.weightG || !city.trim()) return null
      const [from, to] = await Promise.all([client.fromCode(), client.cityCode(city)])
      if (!from || !to) return null
      return client.tariff(tariff, from, to, parcel)
    },
  }
}
