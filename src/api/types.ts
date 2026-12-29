import type { DeliveryEstimate } from '@/core/delivery'
import type { CreateLeadInput, CreateOrderInput, Lead, LeadStatus, Order, OrderStatus } from '@/core/types'

export type PublicOrder = Omit<Order, 'history' | 'idempotencyKey' | 'utm'>
export interface PickupPoint { code: string; name: string; address: string; workTime: string }
export type PaymentOutcome = 'paid' | 'failed' | 'cancelled'
/** форма, которую браузер отправляет на платёжную страницу банка */
export interface PaymentForm { url: string; fields: Record<string, string> }

export interface Api {
  mode: 'local' | 'http'
  createOrder(input: CreateOrderInput): Promise<PublicOrder>
  getOrder(id: string): Promise<PublicOrder | null>
  /** Песочница платёжного шлюза: имитирует webhook банка */
  simulatePayment(id: string, outcome: PaymentOutcome): Promise<PublicOrder>
  retryPayment(id: string): Promise<PublicOrder>
  /** подключённый банк; null — не подключён (тогда имитация оплаты) */
  paymentGateway(): Promise<'modulbank' | null>
  startPayment(id: string): Promise<PaymentForm | null>
  createLead(input: CreateLeadInput): Promise<void>
  /** Город посетителя (по IP на стороне сервера) для подстановки в расчёт доставки; null — не определён */
  geoCity(): Promise<string | null>
  /** Варианты доставки и цены для корзины (расчёт на сервере; без сервера — запасная таблица) */
  quoteDelivery(city: string, items: { sku: string; qty: number }[]): Promise<DeliveryEstimate[]>
  /** Пункты выдачи в городе; пусто, если служба не подключена */
  pickupPoints(city: string): Promise<PickupPoint[]>
  admin: {
    login(user: string, password: string): Promise<boolean>
    logout(): Promise<void>
    isAuthed(): Promise<boolean>
    listOrders(): Promise<Order[]>
    getOrder(id: string): Promise<Order | null>
    setOrderStatus(id: string, status: OrderStatus, note?: string): Promise<Order>
    markPaid(id: string, reason: string): Promise<Order>
    changeDelivery(id: string, provider: string, address: string): Promise<Order>
    approve(id: string, opts: { allowUnpaid?: boolean; reason?: string }): Promise<Order>
    setTrack(id: string, track: string): Promise<Order>
    listLeads(): Promise<Lead[]>
    setLeadStatus(id: string, status: LeadStatus): Promise<Lead>
  }
}
