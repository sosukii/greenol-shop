// Цены доставки для корзины: город или состав изменились — через паузу спрашиваем сервер.
// Пока ответа нет (или сервер недоступен) показываем запасную таблицу, чтобы страница не пустела.
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { api } from '@/api'
import { estimateDelivery, type DeliveryEstimate } from '@/core/delivery'
import { deliveryProviders } from '@/config/site'

export function useDeliveryQuote(city: Ref<string>, items: Ref<{ sku: string; qty: number }[]>) {
  const fetched = ref<DeliveryEstimate[]>([])
  const loading = ref(false)
  let seq = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const count = computed(() => Math.max(1, items.value.reduce((s, i) => s + i.qty, 0)))
  const fallback = computed(() =>
    deliveryProviders.flatMap((p) => { try { return [estimateDelivery(p.id, city.value, count.value)] } catch { return [] } }),
  )
  const options = computed(() => (city.value.trim().length >= 2 ? (fetched.value.length ? fetched.value : fallback.value) : fallback.value.filter((o) => o.provider === 'pickup')))

  watch([city, items], () => {
    clearTimeout(timer)
    const my = ++seq
    fetched.value = []
    if (city.value.trim().length < 2) { loading.value = false; return }
    loading.value = true
    timer = setTimeout(async () => {
      try {
        const r = await api.quoteDelivery(city.value.trim(), items.value)
        if (my === seq) fetched.value = r
      } catch { /* остаётся запасная таблица */ } finally {
        if (my === seq) loading.value = false
      }
    }, 450)
  }, { deep: true, immediate: true })
  onBeforeUnmount(() => clearTimeout(timer))

  const find = (provider: string) => options.value.find((o) => o.provider === provider) ?? null
  return { options, loading, find }
}
