/**
 * Вшивает шрифты бланка в `styles.css` как data-URI.
 *
 *   node scripts/inline-fonts.mjs
 *
 * Зачем: Obsidian ставит плагин только тремя файлами (`main.js`, `styles.css`, `manifest.json`) —
 * так его скачивает BRAT и так его кладут вручную. Отдельная папка `assets/fonts` при такой
 * установке не появляется, и без вшитых шрифтов лист уезжает на системную гарнитуру.
 *
 * Скрипт заменяет `url("assets/fonts/<файл>.woff2")` на `url("data:font/woff2;base64,…")`.
 * Исходные woff2 остаются в `assets/fonts` — это источник для повторной сборки и лицензия OFL.
 * Чтобы вшить шрифты заново (например, после замены файла), верните ссылки из истории
 * (`git checkout HEAD~ -- .obsidian/plugins/charsheet-dev/styles.css` не нужен: достаточно
 * заменить data-URI обратно на путь) и запустите скрипт ещё раз.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stylesPath = path.join(pluginRoot, "styles.css");

const styles = fs.readFileSync(stylesPath, "utf8");
let inlined = 0;
let bytes = 0;

const result = styles.replace(
  /url\(\s*"assets\/fonts\/([^"]+\.woff2)"\s*\)/g,
  (match, name) => {
    const file = path.join(pluginRoot, "assets", "fonts", name);
    if (!fs.existsSync(file)) {
      console.warn(`нет файла ${file} — ссылка оставлена как есть`);
      return match;
    }
    const data = fs.readFileSync(file).toString("base64");
    inlined += 1;
    bytes += data.length;
    return `url("data:font/woff2;base64,${data}")`;
  },
);

if (inlined === 0) {
  console.log("шрифты уже вшиты — styles.css не менялся");
} else {
  fs.writeFileSync(stylesPath, result, "utf8");
  const before = Buffer.byteLength(styles, "utf8");
  const after = Buffer.byteLength(result, "utf8");
  console.log(`вшито начертаний: ${inlined} (${(bytes / 1024).toFixed(1)} КБ base64)`);
  console.log(`styles.css: ${(before / 1024).toFixed(1)} КБ → ${(after / 1024).toFixed(1)} КБ`);
}
