// Центральная конфигурация магазина: бренд, контакты, юридические данные, оплата, доставка.
// Меняйте значения здесь — они используются в шапке, подвале, SEO и на страницах.
const env = ((import.meta as unknown as { env?: Record<string, string> }).env ?? {}) as Record<string, string | undefined>

export const site = {
  name: 'Greenol',
  fullName: 'Официальный интернет-магазин производителя Greenol',
  description:
    'Официальный интернет-магазин производителя Greenol: автохимия, раскоксовка двигателя, промывки, присадки Тотек и защитные материалы для автосервиса.',
  /** Публичный адрес сайта (для canonical, sitemap, Open Graph). Задаётся VITE_SITE_URL. */
  url: ((env.VITE_SITE_URL as string | undefined) ?? 'https://sosukii.github.io/greenol-shop').replace(/\/$/, ''),
  locale: 'ru_RU',
  logo: '/img/logo.webp',
  contacts: {
    phone: '+7 (916) 245-45-24',
    phoneRaw: '+79162454524',
    email: 'msk@greenol.ru',
    address: 'г. Москва, ул. Стартовая, 14Т',
    hours: [
      'Пн–Пт: 08:00–20:00',
      'Сб–Вс: 10:00–19:00',
    ],
    hoursNote: 'Время московское',
    /** Ссылки на мессенджеры: пустые значения не отображаются. */
    messengers: { max: '', telegram: '', whatsapp: '' } as Record<'max' | 'telegram' | 'whatsapp', string>,
  },
  legal: {
    name: 'Индивидуальный предприниматель Панькин Максим Владимирович',
    ogrnip: '318784700350947',
    inn: '781912509855',
    region: 'Представительство компании Greenol в Центральном и Северо-Западном регионах России',
  },
  /** ID счётчика Яндекс Метрики (VITE_YM_ID). Пусто — счётчик не подключается. */
  metrikaId: (env.VITE_YM_ID as string | undefined) ?? '',
  /** sandbox — оплата имитируется; live — только после подключения банка и подтверждения заказчика. */
  paymentMode: ((env.VITE_PAYMENT_MODE as string | undefined) ?? 'sandbox') as 'sandbox' | 'live',
  /** Адрес бэкенда. Пусто — встроенный локальный режим (данные хранятся в браузере). */
  apiUrl: (env.VITE_API_URL as string | undefined) ?? '',
  pageSize: 12,
}

export const paymentMethods = [
  { id: 'card', title: 'Картой онлайн', text: 'Оплата банковской картой на защищённой странице платёжного сервиса. Данные карты на сайте не вводятся.' },
  { id: 'cash', title: 'Наличными при самовывозе', text: 'Только для самовывоза: вы оплачиваете заказ наличными, когда забираете его.' },
  { id: 'invoice', title: 'Безналичный расчёт по счёту', text: 'Подходит для организаций. Вы оформляете заказ, мы выставляем счёт на оплату, после оплаты согласовываем дату получения заказа.' },
] as const

export type PaymentMethodId = (typeof paymentMethods)[number]['id']

/**
 * Тарифы доставки. Набор способов — как на действующем сайте; API СДЭК/Ozon пока не подключены.
 * Стартовые цены СДЭК и самовывоза взяты из оформления действующего сайта (расчёт по Москве),
 * надбавка за штуку и Ozon — условные. Всё показывается как ориентировочное.
 */
export const PICKUP_ADDRESS = 'г. Москва, ул. Стартовая, 14Т'
const allDeliveryProviders = [
  { id: 'cdek', title: 'СДЭК: пункт выдачи', base: 239, perItem: 40, daysMin: 2, daysMax: 6, pickup: false },
  { id: 'cdek-door', title: 'СДЭК: курьер до двери', base: 485, perItem: 40, daysMin: 2, daysMax: 6, pickup: false },
  { id: 'cdek-express', title: 'СДЭК Магистральный экспресс (пункт выдачи)', base: 876, perItem: 40, daysMin: 1, daysMax: 3, pickup: false },
  { id: 'ozon', title: 'Ozon Доставка', base: 300, perItem: 45, daysMin: 3, daysMax: 7, pickup: false },
  { id: 'pickup', title: 'Самовывоз, ул. Стартовая, 14Т', base: 150, perItem: 0, daysMin: 1, daysMax: 2, pickup: true },
] as const

/**
 * Скрытые способы доставки: код остаётся, покупателю и серверу способ недоступен.
 * Ozon вернуть (убрать отсюда), когда Макс подключит магазин и пройдёт пробная отправка.
 */
export const HIDDEN_DELIVERY: string[] = ['ozon']
export const deliveryProviders = allDeliveryProviders.filter((p) => !HIDDEN_DELIVERY.includes(p.id))

export const isPickup = (providerId: string) => !!deliveryProviders.find((p) => p.id === providerId)?.pickup

/** Наличные принимаем только при самовывозе (правило Макса) */
export const paymentAllowed = (method: string, provider: string) => method !== 'cash' || isPickup(provider)

export type DeliveryProviderId = (typeof allDeliveryProviders)[number]['id']
