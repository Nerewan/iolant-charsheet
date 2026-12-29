#!/usr/bin/env bash
#
# Выкладка плагина «Хроники Иоланта» в боевую папку iolanta-charsheet одной командой.
#
#   ./deploy.sh                        # typecheck + сборка + выкладка в <хранилище>/.obsidian/plugins/iolanta-charsheet
#   ./deploy.sh /путь/к/папке          # та же выкладка, но в указанную папку (внутри хранилища)
#   ./deploy.sh --help                 # эта справка
#
# Подробности — README.md, раздел «Установка». Скрипт лишь обёртка над `npm run deploy`:
# при первом запуске сам ставит зависимости, дальше сразу собирает и выкладывает.
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$script_dir"

usage() {
  cat <<'EOF'
Выкладка плагина в папку iolanta-charsheet.

  ./deploy.sh                собрать и выложить в <хранилище>/.obsidian/plugins/iolanta-charsheet
  ./deploy.sh /путь/к/папке  выложить в указанную папку (обязана быть внутри хранилища)
  ./deploy.sh --help         эта справка

Что происходит: npm install (если зависимостей ещё нет), проверка типов, сборка main.js
и копирование файлов плагина. Данные персонажей (data/) не копируются.
EOF
}

target=""
for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    --) ;;
    *) target="$arg" ;;
  esac
done

if ! command -v npm >/dev/null 2>&1; then
  echo "✖ Не найден npm. Установите Node.js (https://nodejs.org) и повторите." >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Первый запуск: ставлю зависимости…"
  npm install
fi

if [ -n "$target" ]; then
  export CHARSHEET_DEPLOY_DIR="$target"
fi

npm run deploy
