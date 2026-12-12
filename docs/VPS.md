# Переезд на VPS (сайт, админка и API на одном сервере)

**Проверено 08.12.2026** на пустом сервере Debian 13: образ собирается, Caddy получает сертификат, живой тест заказа проходит,
копия базы создаётся. Workflow на GitHub ещё не запускался (первый выкат сделан вручную через `rsync`).

Тестовый адрес: `https://90.156.128.218.sslip.io`. Он закрыт от поисковиков; при запуске на боевом домене добавьте в `deploy/.env` строку `ROBOTS_TAG=all`.

**Telegram с этого сервера недоступен** (таймаут до `api.telegram.org`). Уведомления идут так: сервер складывает их в очередь,
а Worker `greenol-api` раз в минуту забирает (`/api/relay/pending`) и отправляет в Telegram. Общий секрет `RELAY_SECRET` лежит
в `deploy/.env` и в секретах Cloudflare; токен бота есть только на Cloudflare. Чаты меняются секретом `TELEGRAM_CHAT_IDS`.

## Доставка СДЭК
Цена доставки считается на сервере по API СДЭК (`server/cdek.ts`): тариф × 1,15, округление вверх (наценка нигде не показывается покупателю).
Нужны `CDEK_ACCOUNT` и `CDEK_SECURE` в `deploy/.env`, а для Cloudflare Worker: `wrangler secret put CDEK_ACCOUNT` и `CDEK_SECURE`.
Склад отправки: `CDEK_FROM_CITY` (по умолчанию Москва). Если СДЭК не отвечает, берётся запасная таблица, цена помечается «ориентировочно».

## Один раз на сервере (Debian 13)
1. `apt-get install curl rsync cron docker.io docker-compose docker-buildx`.
2. Добавить публичный SSH-ключ для выката в `~/.ssh/authorized_keys`.
3. Создать `greenol/deploy/.env` по образцу `deploy/env.example` и добавить в него строку `SITE_HOST=<домен или IP.sslip.io>`.
4. Открыть порты 80 и 443.

## Настройки GitHub
Секреты: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`. Переменная: `VPS_SITE_URL`.

## Выкат
Actions → «Deploy to VPS (manual)» → Run workflow. Порядок: тесты → сборка → копия базы → файлы → перезапуск → проверка.

**Ручной выкат:** сервер отдаёт витрину из папки `dist`, которую образ НЕ собирает. Сначала соберите её локально
(`BASE_PATH=/ VITE_SITE_URL=<адрес> VITE_API_URL=<адрес> npm run build`), потом `rsync` вместе с `dist`.

## Бэкапы
Перед каждым выкатом — автоматически. Ежедневно — через cron на сервере (`crontab -e`):

```bash
0 3 * * * cd ~/greenol && docker compose -f deploy/docker-compose.yml exec -T api node scripts/backup-db.mjs >> ~/backup.log 2>&1
```

Копии лежат в том же томе, что и база. **От потери сервера это не защищает:** раз в неделю копируйте их на другую машину
или в объектное хранилище.

## Восстановление
Остановить API, заменить `/data/shop.db` нужной копией (удалив `shop.db-wal` и `shop.db-shm`), запустить снова.

## Что не переносится само
- Заказы из Cloudflare D1 (там пока только тестовые).
- Определение города по IP: оно работает на данных Cloudflare, на VPS поле останется пустым.
