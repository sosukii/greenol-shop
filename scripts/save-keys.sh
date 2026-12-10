#!/usr/bin/env bash
# Сохраняет ключи служб доставки в ~/.config/greenol/carriers.env (доступ только владельцу).
# Ввод скрытый: ключи не видны на экране, не попадают в историю терминала и в чат.
# Запуск: bash scripts/save-keys.sh cdek   или   bash scripts/save-keys.sh ozon
set -euo pipefail
F="$HOME/.config/greenol/carriers.env"
umask 077
mkdir -p "$(dirname "$F")"; touch "$F"; chmod 600 "$F"

ask() { # имя переменной, подпись
  local v
  read -r -s -p "$2: " v; echo
  [ -n "$v" ] || { echo "Пусто, пропускаю $1"; return; }
  grep -v "^$1=" "$F" > "$F.tmp" || true
  printf '%s=%s\n' "$1" "$v" >> "$F.tmp"
  mv "$F.tmp" "$F"; chmod 600 "$F"
  echo "Сохранено: $1"
}

case "${1:-}" in
  cdek) ask CDEK_ACCOUNT "СДЭК: Account (идентификатор)"; ask CDEK_SECURE "СДЭК: Secure password (секретный ключ)" ;;
  ozon) ask OZON_CLIENT_ID "Ozon: Client ID"; ask OZON_API_KEY "Ozon: API-ключ / Client secret" ;;
  *) echo "Использование: bash scripts/save-keys.sh cdek | ozon"; exit 1 ;;
esac
