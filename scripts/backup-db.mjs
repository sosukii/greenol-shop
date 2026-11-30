// Горячая копия базы SQLite (VACUUM INTO безопасен при работающем сервере).
// Запуск: node scripts/backup-db.mjs [путь к базе] [папка бэкапов]; хранит последние BACKUP_KEEP (14) копий.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

const src = process.argv[2] ?? process.env.DATA_FILE ?? './server/data/shop.db'
const dir = process.argv[3] ?? process.env.BACKUP_DIR ?? './server/data/backups'
const keep = Number(process.env.BACKUP_KEEP ?? 14)

if (!existsSync(src)) {
  console.log(`Базы ${src} ещё нет — копировать нечего`)
  process.exit(0)
}
mkdirSync(dir, { recursive: true })
const target = join(dir, `shop-${new Date().toISOString().replace(/[:.]/g, '-')}.db`)
const db = new DatabaseSync(src)
db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`)
db.close()

// проверяем, что копия читается и цела
const copy = new DatabaseSync(target, { readOnly: true })
const check = copy.prepare('PRAGMA integrity_check').get()
copy.close()
if (check.integrity_check !== 'ok') throw new Error('Копия повреждена: ' + check.integrity_check)

const old = readdirSync(dir).filter((f) => /^shop-.*\.db$/.test(f)).sort().slice(0, -keep)
for (const f of old) unlinkSync(join(dir, f))
console.log(`Копия: ${target}; удалено старых: ${old.length}`)
