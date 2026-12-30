<script setup lang="ts">
// Передача заказа в доставку: смена способа → «Одобрить и передать» → статус и трек-номер.
import { computed, ref, watch } from 'vue'
import { api } from '@/api'
import { deliveryProviders, isPickup } from '@/config/site'
import { ValidationError, type Order } from '@/core/types'
import { formatDate, formatPrice } from '@/utils/format'
import { UiAlert, UiButton, UiCheckbox, UiInput, UiSelect, UiTextarea } from '@/components/ui'

const props = defineProps<{ order: Order }>()
const emit = defineEmits<{ updated: [order: Order] }>()

const provider = ref(props.order.delivery.provider)
const address = ref(props.order.delivery.address)
const allowUnpaid = ref(false)
const reason = ref('')
const track = ref('')
const busy = ref(false)
const errors = ref<Record<string, string>>({})
watch(() => props.order, (o) => { provider.value = o.delivery.provider; address.value = o.delivery.address })

const unpaid = computed(() => props.order.payment.status !== 'paid')
const closed = computed(() => props.order.status === 'cancelled' || props.order.status === 'completed')
watch([provider, address], () => { errors.value = {} })
const changed = computed(() => provider.value !== props.order.delivery.provider || (!isPickup(provider.value) && address.value !== props.order.delivery.address))
const errorText = computed(() => Object.values(errors.value).join('. '))

async function run(action: () => Promise<Order>) {
  if (busy.value) return
  busy.value = true
  errors.value = {}
  try {
    emit('updated', await action())
  } catch (e) {
    errors.value = e instanceof ValidationError ? e.fields : { common: 'Не удалось выполнить действие. Обновите страницу и повторите.' }
    // после ошибки службы доставки в истории появляется запись — подтягиваем свежий заказ
    const fresh = await api.admin.getOrder(props.order.id).catch(() => null)
    if (fresh) emit('updated', fresh)
  } finally {
    busy.value = false
  }
}
const saveDelivery = () => run(() => api.admin.changeDelivery(props.order.id, provider.value, address.value))
const approve = () => run(() => api.admin.approve(props.order.id, { allowUnpaid: allowUnpaid.value, reason: reason.value }))
const saveTrack = () => run(() => api.admin.setTrack(props.order.id, track.value)).then(() => { if (!errorText.value) track.value = '' })

const classes = {
  card: 'rounded-2xl border border-slate-200 bg-white p-5',
  h2: 'mb-3 text-lg font-semibold',
  col: 'flex flex-col gap-3',
  dl: 'grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 text-sm',
  dt: 'text-slate-500',
}
</script>

<template>
  <section :class="classes.card" aria-labelledby="od-ship">
    <h2 id="od-ship" :class="classes.h2">Передача в доставку</h2>
    <UiAlert v-if="errorText" tone="danger" class="mb-3">{{ errorText }}</UiAlert>
    <UiAlert v-if="order.delivery.newCost !== undefined" tone="warning" class="mb-3">
      Новая стоимость доставки ≈ {{ formatPrice(order.delivery.newCost) }}, оплачено {{ formatPrice(order.delivery.price) }}. Согласуйте разницу с покупателем.
    </UiAlert>

    <div v-if="order.shipment" :class="classes.col">
      <UiAlert v-if="order.shipment.test" tone="warning">Тестовый режим: в службу доставки ничего не отправлено.</UiAlert>
      <dl :class="classes.dl">
        <dt :class="classes.dt">Статус</dt><dd>{{ order.shipment.pickup ? 'Ожидает самовывоза' : 'Передан в доставку' }}</dd>
        <dt :class="classes.dt">Когда</dt><dd>{{ formatDate(order.shipment.createdAt) }}</dd>
        <template v-if="!order.shipment.pickup"><dt :class="classes.dt">Трек-номер</dt><dd class="break-all">{{ order.shipment.trackNumber || 'пока нет' }}</dd></template>
      </dl>
      <template v-if="!order.shipment.pickup">
        <UiInput v-model="track" mask="track" label="Вписать трек-номер вручную" />
        <UiButton variant="outline" :loading="busy" :disabled="!track.trim()" @click="saveTrack">Сохранить трек-номер</UiButton>
      </template>
    </div>

    <p v-else-if="closed" class="text-sm text-slate-500">Заказ закрыт, передача в доставку недоступна.</p>

    <div v-else :class="classes.col">
      <UiSelect v-model="provider" label="Способ доставки" :options="deliveryProviders.map((p) => ({ value: p.id, label: p.title }))" />
      <UiInput v-if="!isPickup(provider)" v-model="address" label="Адрес или пункт выдачи для отправки" />
      <UiButton v-if="changed" variant="outline" :loading="busy" @click="saveDelivery">Сохранить доставку</UiButton>
      <template v-if="unpaid">
        <UiAlert tone="warning">Заказ не оплачен.</UiAlert>
        <UiCheckbox v-model="allowUnpaid" label="Передать без оплаты" />
        <UiTextarea v-if="allowUnpaid" v-model="reason" label="Причина передачи без оплаты" :rows="2" />
      </template>
      <UiButton :loading="busy" :disabled="changed || (unpaid && !allowUnpaid)" @click="approve">Одобрить и передать в доставку</UiButton>
      <p v-if="changed" class="text-sm text-slate-500">Сначала сохраните изменения доставки.</p>
    </div>
  </section>
</template>
