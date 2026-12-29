// Точка входа Cloudflare Workers: то же приложение Hono, что и на Node, но с хранилищем D1.
// Секреты задаются через `wrangler secret put`, обычные переменные — в wrangler.toml [vars].
import { createApp } from './app'
import { d1Store, type D1Like } from './d1Store'
import { notifierFromEnv } from './notify'
import { relayOnce } from './relay'
import { cdekQuoter, createCdekClient } from './cdek'
import { modulbankFromEnv } from './modulbank'

interface Env {
  DB: D1Like
  SESSION_SECRET: string
  ADMIN_PASSWORD_HASH: string
  PAYMENT_WEBHOOK_SECRET: string
  ADMIN_USER?: string
  ALLOWED_ORIGINS?: string
  PAYMENT_MODE?: string
  CROSS_SITE_COOKIES?: string
  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_CHAT_IDS?: string
  ADMIN_URL?: string
  /** сервер магазина, у которого забираем уведомления, и секрет к его очереди */
  RELAY_SOURCE?: string
  RELAY_SECRET?: string
  CDEK_ACCOUNT?: string
  CDEK_SECURE?: string
  CDEK_FROM_CITY?: string
  SITE_URL?: string
  MODULBANK_MERCHANT?: string
  MODULBANK_SECRET?: string
  MODULBANK_SNO?: string
  MODULBANK_VAT?: string
  MODULBANK_METHODS?: string
}

let cached: ReturnType<typeof createApp> | undefined

export default {
  // по расписанию из wrangler.toml
  async scheduled(_event: unknown, env: Env) {
    const chatIds = (env.TELEGRAM_CHAT_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    if (!env.RELAY_SOURCE || !env.RELAY_SECRET || !env.TELEGRAM_BOT_TOKEN || !chatIds.length) return
    await relayOnce({ source: env.RELAY_SOURCE, secret: env.RELAY_SECRET, token: env.TELEGRAM_BOT_TOKEN, chatIds })
  },
  fetch(request: Request, env: Env, ctx: unknown) {
    const cdek = env.CDEK_ACCOUNT && env.CDEK_SECURE ? createCdekClient({ account: env.CDEK_ACCOUNT, secure: env.CDEK_SECURE, fromCity: env.CDEK_FROM_CITY }) : undefined
    cached ??= createApp({
      store: d1Store(env.DB),
      cdek,
      modulbank: modulbankFromEnv(env as unknown as Record<string, string | undefined>),
      quoter: cdek && cdekQuoter(cdek),
      notifier: notifierFromEnv(env),
      sessionSecret: env.SESSION_SECRET,
      adminUser: env.ADMIN_USER ?? 'admin',
      adminHash: env.ADMIN_PASSWORD_HASH,
      webhookSecret: env.PAYMENT_WEBHOOK_SECRET,
      paymentMode: env.PAYMENT_MODE === 'live' ? 'live' : 'sandbox',
      allowedOrigins: (env.ALLOWED_ORIGINS ?? '').split(',').filter(Boolean),
      secureCookies: true,
      crossSiteCookies: env.CROSS_SITE_COOKIES === 'true',
    })
    return cached.fetch(request, env, ctx as never)
  },
}
