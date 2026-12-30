<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useCartStore } from '@/stores/cart'
import { formatPrice, plural } from '@/utils/format'
import { useSeo } from '@/composables/useSeo'
import { ecommerce, track } from '@/composables/analytics'
import ProductImage from '@/components/catalog/ProductImage.vue'
import { UiBreadcrumbs, UiButton, UiEmptyState, UiIcon, UiProgressRing, UiQuantity, UiSkeleton } from '@/components/ui'
import DeliveryEstimate from '@/components/delivery/DeliveryEstimate.vue'

useSeo({ title: 'Корзина — Greenol', description: 'Ваша корзина в интернет-магазине Greenol.', path: '/cart', noindex: true })
const cart = useCartStore()
const deliveryPrice = ref<number | null>(null)
const total = computed(() => cart.subtotal + (deliveryPrice.value ?? 0))
onMounted(() => { if (cart.items.length) track('view_cart', { items: cart.count }) })

/** Сколько товар крутится в «удалении», прежде чем уйти из корзины */
const REMOVE_DELAY = 4000
const removing = ref<Record<string, ReturnType<typeof setTimeout>>>({})

function startRemove(sku: string) {
  removing.value[sku] ??= setTimeout(() => remove(sku), REMOVE_DELAY)
}

// ушли со страницы раньше: удаляем сразу, человек уже попросил
onBeforeUnmount(() => {
  for (const sku of Object.keys(removing.value)) remove(sku)
})

function remove(sku: string) {
  clearTimeout(removing.value[sku])
  delete removing.value[sku]
  const i = cart.items.find((x) => x.sku === sku)
  if (i) ecommerce('remove', [{ id: i.sku, name: i.title, price: i.price, quantity: i.qty }])
  cart.remove(sku)
}

const classes = {
  title: 'mb-5 text-2xl font-bold sm:text-3xl',
  layout: 'grid gap-6 lg:grid-cols-[1fr_22rem]',
  list: 'flex flex-col gap-3',
  row: 'relative rounded-2xl border border-slate-200 bg-white p-3 sm:p-4',
  removing: 'pointer-events-none select-none blur-sm',
  overlay: 'absolute inset-0 flex items-center justify-center',
  content: 'grid grid-cols-[4.5rem_1fr] gap-x-4 gap-y-3 transition sm:grid-cols-[5.5rem_1fr_auto]',
  info: 'flex min-w-0 flex-col justify-between gap-2',
  name: 'font-medium leading-5 hover:text-brand-600',
  sub: 'mt-1 text-sm text-slate-500',
  // справа количество: главный элемент строки; сумма приглушена
  right: 'col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-end sm:justify-center sm:self-center',
  sum: 'text-sm tabular-nums text-slate-500',
  remove: 'inline-flex size-8 items-center justify-center self-start rounded-xl text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600',
  summary: 'flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 lg:sticky lg:top-24 lg:self-start',
  line: 'flex justify-between gap-4',
  total: 'flex justify-between border-t border-slate-200 pt-3 text-xl font-bold',
  delivery: 'border-t border-slate-100 pt-3',
}
</script>

<template>
  <UiBreadcrumbs :items="[{ label: 'Главная', to: '/' }, { label: 'Корзина' }]" />
  <h1 :class="classes.title">Корзина</h1>
  <div v-if="!cart.ready" :class="classes.layout"><UiSkeleton class="h-32" /><UiSkeleton class="h-48" /></div>
  <UiEmptyState v-else-if="!cart.items.length" title="В корзине пока пусто" text="Выберите товары в каталоге — они появятся здесь.">
    <UiButton to="/catalog">Перейти в каталог</UiButton>
  </UiEmptyState>
  <div v-else :class="classes.layout">
    <ul :class="classes.list">
      <li v-for="item in cart.items" :key="item.sku" :class="classes.row">
        <div data-testid="cart-row-content" :class="[classes.content, item.sku in removing && classes.removing]" :inert="item.sku in removing">
          <RouterLink :to="`/product/${item.slug}`" tabindex="-1" aria-hidden="true" class="self-start"><ProductImage :id="item.image" :alt="item.title" sizes="96px" /></RouterLink>
          <div :class="classes.info">
            <div>
              <RouterLink :to="`/product/${item.slug}`" :class="classes.name">{{ item.title }}</RouterLink>
              <p :class="classes.sub">{{ item.label ? item.label + ' · ' : '' }}{{ formatPrice(item.price) }} за шт.</p>
            </div>
            <button type="button" :class="classes.remove" :aria-label="`Удалить: ${item.title}`" @click="startRemove(item.sku)"><UiIcon name="trash" :size="16" /></button>
          </div>
          <div :class="classes.right">
            <UiQuantity :model-value="item.qty" :remove-label="`Удалить последнюю штуку: ${item.title}`" @update:model-value="cart.setQty(item.sku, $event)" @remove="startRemove(item.sku)" />
            <span :class="classes.sum">{{ formatPrice(item.price * item.qty) }}</span>
          </div>
        </div>
        <div v-if="item.sku in removing" :class="classes.overlay" role="status" :aria-label="`Удаляем: ${item.title}`">
          <UiProgressRing :duration="REMOVE_DELAY" />
        </div>
      </li>
    </ul>
    <aside :class="classes.summary" aria-label="Итого">
      <div :class="classes.line"><span>{{ cart.count }} {{ plural(cart.count, 'товар', 'товара', 'товаров') }}</span><span>{{ formatPrice(cart.subtotal) }}</span></div>
      <div :class="classes.delivery"><DeliveryEstimate :items="cart.items" label="Город доставки" selectable @price="deliveryPrice = $event" /></div>
      <div :class="classes.total"><span>Итого</span><span data-testid="cart-total">{{ formatPrice(total) }}</span></div>
      <p v-if="deliveryPrice === null" class="text-sm text-slate-500">Пока без доставки.</p>
      <UiButton to="/checkout" size="lg" block>Оформить заказ</UiButton>
    </aside>
  </div>
</template>
