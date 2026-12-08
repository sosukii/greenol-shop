// Очередь уведомлений для сервера, который сам не достаёт до Telegram: сообщения складываются в SQLite,
// а Cloudflare Worker забирает их по расписанию (server/relay.ts). Персональных данных в тексте нет.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { orderMessage, type Notifier } from './notify'

export interface Outbox {
  add(text: string): void
  pending(limit?: number): { id: number; text: string }[]
  ack(ids: number[]): void
}

export function sqliteOutbox(path: string): Outbox & { close(): void } {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL)')
  const insert = db.prepare('INSERT INTO outbox (text) VALUES (?)')
  const select = db.prepare('SELECT id, text FROM outbox ORDER BY id LIMIT ?')
  const remove = db.prepare('DELETE FROM outbox WHERE id = ?')
  return {
    close: () => db.close(), // ссылка на db в замыкании не даёт GC закрыть базу
    add: (text) => { insert.run(text) },
    pending: (limit = 20) => select.all(limit).map((r) => ({ id: Number(r.id), text: String(r.text) })),
    ack: (ids) => { for (const id of ids) remove.run(id) },
  }
}

export function outboxNotifier(outbox: Outbox, adminUrl?: string): Notifier {
  return {
    orderCreated: async (o) => outbox.add(orderMessage('Новый заказ', o, adminUrl)),
    orderPaid: async (o) => outbox.add(orderMessage('Оплачен заказ', o, adminUrl)),
  }
}
