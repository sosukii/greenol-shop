// Интернет-эквайринг Модульбанка: форма на платёжную страницу и проверка уведомления банка.
// Подпись и поля повторяют модуль банка github.com/modulbank-pay/modulbank-woocommerce.
// Работает на Node и Cloudflare Workers. Секретный ключ в ответы и логи не попадает.
import type { Order } from '../src/core/types'

export const MODULBANK_PAY_URL = 'https://pay.modulbank.ru/pay'

export interface ModulbankConfig {
  merchant: string
  secret: string
  /** отдельный ключ банка для тестовых платежей (testing=1); нет — берётся основной */
  testSecret?: string
  /** система налогообложения для чека */
  sno: string
  /** код ставки НДС в чеке; пусто — чек не передаётся (и боевые платежи запрещены) */
  vat?: string
  /** адрес сайта: куда вернуть покупателя и прислать уведомление */
  siteUrl: string
  /** способы оплаты на странице банка, например ['sbp','card']; пусто — настройки кабинета */
  methods?: string[]
}

export function modulbankFromEnv(env: Record<string, string | undefined>): ModulbankConfig | undefined {
  if (!env.MODULBANK_MERCHANT || !env.MODULBANK_SECRET || !env.SITE_URL) return undefined
  return {
    merchant: env.MODULBANK_MERCHANT,
    secret: env.MODULBANK_SECRET,
    testSecret: env.MODULBANK_TEST_SECRET || undefined,
    sno: env.MODULBANK_SNO || 'usn_income_outcome',
    vat: env.MODULBANK_VAT || undefined,
    siteUrl: (env.PAYMENT_SITE_URL || env.SITE_URL).replace(/\/$/, ''),
    methods: env.MODULBANK_METHODS?.split(',').map((s) => s.trim()).filter(Boolean),
  }
}

const bytes = (s: string) => new TextEncoder().encode(s)
const base64 = (s: string) => btoa(Array.from(bytes(s), (b) => String.fromCharCode(b)).join(''))
const sha1 = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', bytes(s))), (b) => b.toString(16).padStart(2, '0')).join('')

/** непустые поля кроме signature по алфавиту, k=base64(v) через &, затем дважды sha1(ключ + данные) */
export async function sign(params: Record<string, string>, secret: string) {
  const data = Object.keys(params).filter((k) => k !== 'signature' && params[k] !== '').sort().map((k) => `${k}=${base64(params[k])}`).join('&')
  return sha1(secret + (await sha1(secret + data)))
}

const itemName = (s: string) => s.replace(/[^0-9a-zа-яё"(),.:; -]/gi, '').slice(0, 64)

const keyFor = (cfg: ModulbankConfig, testing: boolean) => (testing && cfg.testSecret) || cfg.secret

export async function paymentForm(cfg: ModulbankConfig, order: Order, testing: boolean) {
  const back = `${cfg.siteUrl}/order?id=${encodeURIComponent(order.id)}`
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
  const fields: Record<string, string> = {
    merchant: cfg.merchant,
    testing: testing ? '1' : '0',
    unix_timestamp: String(Math.floor(Date.now() / 1000)),
    salt,
    amount: order.total.toFixed(2),
    currency: 'RUB',
    order_id: order.id,
    description: `Заказ № ${order.number}`,
    client_name: order.customer.name,
    client_phone: order.customer.phone,
    client_email: order.customer.email ?? '',
    success_url: back,
    fail_url: back,
    cancel_url: back,
    callback_url: `${cfg.siteUrl}/api/payments/modulbank`,
  }
  if (cfg.methods?.length) fields.show_payment_methods = JSON.stringify(cfg.methods)
  if (cfg.vat) {
    const line = (name: string, price: number, quantity: number, payment_object: 'commodity' | 'service') =>
      ({ name: itemName(name), price, quantity, payment_object, payment_method: 'full_prepayment', sno: cfg.sno, vat: cfg.vat })
    const items = order.items.map((i) => line(i.label ? `${i.title}, ${i.label}` : i.title, i.price, i.qty, 'commodity'))
    if (order.delivery.price > 0) items.push(line('Доставка', order.delivery.price, 1, 'service'))
    fields.receipt_contact = order.customer.email || order.customer.phone
    fields.receipt_items = JSON.stringify(items)
  }
  fields.signature = await sign(fields, keyFor(cfg, testing))
  for (const k of Object.keys(fields)) if (fields[k] === '') delete fields[k]
  return { url: MODULBANK_PAY_URL, fields }
}

/** null — уведомление не наше или подделано */
export async function readCallback(cfg: ModulbankConfig, data: Record<string, string>, testing: boolean) {
  if (data.signature !== (await sign(data, keyFor(cfg, testing)))) return null
  if (data.merchant !== cfg.merchant || data.testing !== (testing ? '1' : '0') || data.currency !== 'RUB') return null
  const status = data.state === 'COMPLETE' || data.state === 'AUTHORIZED' ? ('paid' as const) : data.state === 'FAILED' ? ('failed' as const) : undefined
  return { orderId: data.order_id, amount: Number(data.amount), status }
}
