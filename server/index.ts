// Запуск: npm run server  (переменные окружения — см. .env.example)
import { serve } from '@hono/node-server'
import { createApp } from './app'
import { sqliteStore } from './sqliteStore'
import { notifierFromEnv } from './notify'
import { outboxNotifier, sqliteOutbox } from './outbox'
import { cdekQuoter, createCdekClient } from './cdek'
import { modulbankFromEnv } from './modulbank'

const need = (k: string) => {
  const v = process.env[k]
  if (!v) throw new Error(`Не задана переменная окружения ${k} (см. .env.example)`)
  return v
}

if (process.argv[1]?.endsWith('server/index.ts')) {
  const dataFile = process.env.DATA_FILE ?? './server/data/shop.db'
  // RELAY_SECRET задан — до Telegram отсюда не достать, уведомления забирает пересыльщик
  const relay = process.env.RELAY_SECRET ? { outbox: sqliteOutbox(dataFile), secret: process.env.RELAY_SECRET } : undefined
  const cdek = process.env.CDEK_ACCOUNT && process.env.CDEK_SECURE
    ? createCdekClient({ account: process.env.CDEK_ACCOUNT, secure: process.env.CDEK_SECURE, fromCity: process.env.CDEK_FROM_CITY })
    : undefined
  const app = createApp({
    store: sqliteStore(dataFile),
    cdek,
    modulbank: modulbankFromEnv(process.env),
    quoter: cdek && cdekQuoter(cdek),
    relay,
    sessionSecret: need('SESSION_SECRET'),
    notifier: relay ? outboxNotifier(relay.outbox, process.env.ADMIN_URL) : notifierFromEnv(process.env),
    adminUser: need('ADMIN_USER'),
    adminHash: need('ADMIN_PASSWORD_HASH'),
    webhookSecret: need('PAYMENT_WEBHOOK_SECRET'),
    paymentMode: process.env.PAYMENT_MODE === 'live' ? 'live' : 'sandbox',
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173').split(','),
    secureCookies: process.env.NODE_ENV === 'production',
    crossSiteCookies: process.env.CROSS_SITE_COOKIES === 'true',
  })
  const port = Number(process.env.PORT ?? 8787)
  serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => console.log(`API: http://localhost:${port}`))
}
