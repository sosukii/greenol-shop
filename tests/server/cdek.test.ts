import { describe, expect, it } from 'vitest'
import { cdekQuoter, createCdekClient } from '../../server/cdek'
import { buildParcel } from '@/core/parcel'

type Call = { url: string; method: string; body?: string }
function fakeCdek(over: { tariffs?: unknown[]; cityFails?: boolean } = {}) {
  const calls: Call[] = []
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    calls.push({ url: u, method: init?.method ?? 'GET', body: init?.body ? String(init.body) : undefined })
    const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 })
    if (u.endsWith('/oauth/token')) return ok({ access_token: 'tok', expires_in: 3600 })
    if (u.includes('/location/cities')) {
      if (over.cityFails) return new Response('boom', { status: 500 })
      const city = decodeURIComponent(new URL(u).searchParams.get('city') ?? '')
      return ok([{ code: city === 'Москва' ? 44 : 137, city }])
    }
    if (u.endsWith('/calculator/tariff')) {
      const code = JSON.parse(String(init?.body)).tariff_code
      const t = (over.tariffs ?? [
        { tariff_code: 136, delivery_sum: 590, total_sum: 631.3, period_min: 4, period_max: 5 },
        { tariff_code: 137, delivery_sum: 845, total_sum: 904.15, period_min: 5, period_max: 6 },
        { tariff_code: 62, delivery_sum: 2820, total_sum: 3017.4, period_min: 4, period_max: 5 },
      ]).find((x) => (x as { tariff_code: number }).tariff_code === code)
      return t ? ok(t) : ok({ errors: [{ code: 'no-tariff' }] })
    }
    return new Response('?', { status: 404 })
  }) as unknown as typeof fetch
  return { calls, fetchFn }
}
const parcel = buildParcel([{ slug: 'raskoksovka-dvigatelya-reanimator', qty: 1 }])

describe('клиент СДЭК', () => {
  it('считает тариф по коду города и параметрам посылки', async () => {
    const { calls, fetchFn } = fakeCdek()
    const q = cdekQuoter(createCdekClient({ account: 'a', secure: 's', fetchFn }))
    const r = await q.quote('cdek', 'Новосибирск', parcel)
    expect(r).toEqual({ carrierCost: 631.3, daysMin: 4, daysMax: 5 })
    const body = JSON.parse(calls.find((c) => c.url.endsWith('/calculator/tariff'))!.body!)
    expect(body.from_location.code).toBe(44)
    expect(body.to_location.code).toBe(137)
    expect(body.packages[0].weight).toBe(540)
  })
  it('берёт сумму с НДС (total_sum), а не delivery_sum без налога', async () => {
    const q = cdekQuoter(createCdekClient({ account: 'a', secure: 's', fetchFn: fakeCdek().fetchFn }))
    expect((await q.quote('cdek', 'Новосибирск', parcel))?.carrierCost).toBe(631.3)
  })
  it('сопоставляет способы доставки с тарифами: ПВЗ 136, курьер 137, магистральный 62', async () => {
    const q = cdekQuoter(createCdekClient({ account: 'a', secure: 's', fetchFn: fakeCdek().fetchFn }))
    expect((await q.quote('cdek-door', 'Новосибирск', parcel))?.carrierCost).toBe(904.15)
    expect((await q.quote('cdek-express', 'Новосибирск', parcel))?.carrierCost).toBe(3017.4)
  })
  it('для Ozon и неизвестного способа вернёт null', async () => {
    const q = cdekQuoter(createCdekClient({ account: 'a', secure: 's', fetchFn: fakeCdek().fetchFn }))
    expect(await q.quote('ozon', 'Казань', parcel)).toBeNull()
  })
  it('если тарифа нет в ответе или у товара неизвестен вес — null', async () => {
    const q = cdekQuoter(createCdekClient({ account: 'a', secure: 's', fetchFn: fakeCdek({ tariffs: [] }).fetchFn }))
    expect(await q.quote('cdek', 'Казань', parcel)).toBeNull()
    const q2 = cdekQuoter(createCdekClient({ account: 'a', secure: 's', fetchFn: fakeCdek().fetchFn }))
    expect(await q2.quote('cdek', 'Казань', { weightG: 0, sizeCm: null, missing: ['x'] })).toBeNull()
  })
  it('токен и повторные расчёты кэшируются', async () => {
    const { calls, fetchFn } = fakeCdek()
    const q = cdekQuoter(createCdekClient({ account: 'a', secure: 's', fetchFn }))
    await q.quote('cdek', 'Казань', parcel)
    await q.quote('cdek', 'Казань', parcel)
    expect(calls.filter((c) => c.url.endsWith('/oauth/token'))).toHaveLength(1)
    expect(calls.filter((c) => c.url.endsWith('/calculator/tariff'))).toHaveLength(1)
  })
  it('если город не найден — null, ключи не попадают в сообщения об ошибках', async () => {
    const q = cdekQuoter(createCdekClient({ account: 'ACC', secure: 'SECRET', fetchFn: fakeCdek({ cityFails: true }).fetchFn }))
    await expect(q.quote('cdek', 'Казань', parcel)).rejects.toThrow(/^(?!.*SECRET)/)
  })
})

describe('адрес пункта выдачи', () => {
  it('в списке — улица и дом, без индекса и города: они уже выбраны и съедают всю строку', async () => {
    const fetchFn = (async (url: unknown) => new Response(JSON.stringify(String(url).includes('oauth')
      ? { access_token: 't', expires_in: 3600 }
      : [{ code: 'SPB1', name: 'SPB1', location: { address: 'ул. Садовая, 1', address_full: '190000, Россия, Санкт-Петербург, Санкт-Петербург, ул. Садовая, 1' } }]))) as typeof fetch
    const [p] = await createCdekClient({ account: 'a', secure: 's', fetchFn }).pickupPoints(137)
    expect(p.address).toBe('ул. Садовая, 1')
  })
})
