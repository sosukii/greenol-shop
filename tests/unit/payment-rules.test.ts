import { describe, expect, it } from 'vitest'
import { paymentAllowed } from '@/config/site'
import { createOrder } from '@/core/orders'
import { changeDelivery } from '@/core/shipping'
import { memoryStore, orderInput } from './helpers'

const pickup = { provider: 'pickup', city: '', address: '' }

describe('наличные — только при самовывозе', () => {
  it('разрешения по способам', () => {
    expect(paymentAllowed('cash', 'pickup')).toBe(true)
    expect(paymentAllowed('cash', 'cdek')).toBe(false)
    expect(paymentAllowed('card', 'cdek')).toBe(true)
    expect(paymentAllowed('invoice', 'cdek-door')).toBe(true)
  })
  it('заказ с доставкой и наличными не принимается', async () => {
    const store = memoryStore()
    await expect(createOrder(store, orderInput({ paymentMethod: 'cash' }))).rejects.toMatchObject({ fields: { paymentMethod: expect.stringContaining('самовывоз') } })
    expect(store.orders).toHaveLength(0)
  })
  it('самовывоз с наличными принимается', async () => {
    const o = await createOrder(memoryStore(), orderInput({ paymentMethod: 'cash', delivery: pickup }))
    expect(o.payment.status).toBe('unpaid')
  })
  it('менеджер не может перевести наличный заказ с самовывоза на доставку', async () => {
    const store = memoryStore()
    const o = await createOrder(store, orderInput({ paymentMethod: 'cash', delivery: pickup }))
    await expect(changeDelivery(store, o.id, 'cdek', 'ПВЗ', 'admin')).rejects.toMatchObject({ fields: { provider: expect.stringContaining('наличн') } })
  })
})
