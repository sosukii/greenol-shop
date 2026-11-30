import { describe, expect, it } from 'vitest'
import { products } from '@/data/catalog'
import { buildParcel, shippingData } from '@/core/parcel'

describe('параметры посылки', () => {
  it('у каждого товара каталога есть запись о весе и габаритах', () => {
    for (const p of products) expect(shippingData[p.slug], p.slug).toBeDefined()
  })
  it('вес суммируется по количеству, товары складываются стопкой', () => {
    const p = buildParcel([{ slug: 'raskoksovka-dvigatelya-reanimator', qty: 2 }, { slug: 'reanimator-compressor-raskoksovka-450-ml', qty: 1 }])
    expect(p.weightG).toBe(540 * 2 + 500)
    expect(p.sizeCm).toEqual([20, 20, 55]) // 20+20 (два куба) + 15
    expect(p.missing).toEqual([])
  })
  it('нет веса или габаритов — расчёт помечается неполным, значения не выдумываются', () => {
    const p = buildParcel([{ slug: 'totek-astra-robot-1', qty: 1 }])
    expect(p.sizeCm).toBeNull()
    expect(p.weightG).toBe(0)
    expect(p.missing).toEqual(['totek-astra-robot-1'])
  })
})
