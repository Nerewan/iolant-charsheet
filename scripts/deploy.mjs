/**
 * Выкладка собранного плагина в боевую папку хранилища.
 *
 *   npm run deploy        # build + эта выкладка
 *   node scripts/deploy.mjs   # только выкладка (нужен готовый main.js)
 *
 * Куда: <хранилище>/.obsidian/plugins/iolanta-charsheet
 * Переопределить папку: CHARSHEET_DEPLOY_DIR=/путь/к/папке/плагина npm run deploy
 *
 * Копирование разрешено только внутри папки разработки (AGENTS.md, «Границы»),
 * т.е. цель обязана находиться внутри хранилища — иначе скрипт падает.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

/** id плагина в боевой папке (у папки разработки свой id: charsheet-dev). */
const RELEASE_ID = "iolanta-charsheet";
/** Файлы, без которых Obsidian плагин не загрузит. */
const REQUIRED_FILES = ["main.js", "styles.css", "versions.json"];

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(scriptDir, "..");
// <хранилище>/.obsidian/plugins/charsheet-dev → <хранилище>
const vaultRoot = path.resolve(pluginRoot, "../../..");

const targetDir = process.env.CHARSHEET_DEPLOY_DIR
  ? path.resolve(process.env.CHARSHEET_DEPLOY_DIR)
  : path.join(vaultRoot, ".obsidian", "plugins", RELEASE_ID);

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function mb(bytes) {
  return `${(bytes / 1024).toFixed(1)} КБ`;
}

/* ---------- проверки ---------- */

for (const file of ["main.js", "styles.css"]) {
  if (!fs.existsSync(path.join(pluginRoot, file))) {
    fail(`нет ${file} — сначала соберите: npm run build`);
  }
}

if (!isInside(vaultRoot, targetDir)) {
  fail(
    `цель ${targetDir} вне папки разработки (${vaultRoot}).\n` +
      `  Копирование за её пределы запрещено — эту операцию делает разработчик вручную.\n` +
      `  Если папка всё же нужна, задайте CHARSHEET_DEPLOY_DIR внутри хранилища.`,
  );
}

/* ---------- копирование ---------- */

fs.mkdirSync(targetDir, { recursive: true });

const copied = [];

for (const file of REQUIRED_FILES) {
  const from = path.join(pluginRoot, file);
  if (!fs.existsSync(from)) continue;
  fs.copyFileSync(from, path.join(targetDir, file));
  copied.push(file);
}

// Манифест: тот же, что в разработке, но с боевым id (папка = id, иначе Obsidian ругается
// на несовпадение и второй плагин конфликтует с папкой разработки по id).
const manifest = JSON.parse(fs.readFileSync(path.join(pluginRoot, "manifest.json"), "utf8"));
manifest.id = RELEASE_ID;
fs.writeFileSync(
  path.join(targetDir, "manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
  "utf8",
);
copied.push("manifest.json");

/* ---------- конфиги ---------- */

const configSrc = path.join(pluginRoot, "config");
const configDst = path.join(targetDir, "config");
const copiedConfigs = [];
const keptConfigs = [];

if (fs.existsSync(configSrc)) {
  fs.mkdirSync(configDst, { recursive: true });
  for (const file of fs.readdirSync(configSrc).filter((f) => f.endsWith(".json")).sort()) {
    const to = path.join(configDst, file);
    if (fs.existsSync(to)) {
      // Уже выложенный конфиг не трогаем: его правят прямо в боевой папке без пересборки.
      keptConfigs.push(file);
      continue;
    }
    fs.copyFileSync(path.join(configSrc, file), to);
    copiedConfigs.push(file);
  }
}

/* ---------- встроенные ресурсы ---------- */

// Шрифты бланка вшиты в styles.css как data-URI (`node scripts/inline-fonts.mjs`):
// так плагин работает и там, где папки assets нет (установка через BRAT кладёт только
// main.js, styles.css и manifest.json). Здесь assets/ копируется как источник woff2
// и для лицензии OFL.
const assetsSrc = path.join(pluginRoot, "assets");
const assetsDst = path.join(targetDir, "assets");
const copiedAssets = [];

if (fs.existsSync(assetsSrc)) {
  // assets/ — сгенерированная копия: устаревшие файлы (например, старые шрифты) не должны оставаться.
  fs.rmSync(assetsDst, { recursive: true, force: true });
  fs.cpSync(assetsSrc, assetsDst, { recursive: true });
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else copiedAssets.push(path.relative(pluginRoot, full).split(path.sep).join("/"));
    }
  };
  walk(assetsSrc);
  copiedAssets.sort();
}

/* ---------- отчёт ---------- */

const sizes = ["main.js", "styles.css"]
  .map((file) => `${file} ${mb(fs.statSync(path.join(targetDir, file)).size)}`)
  .join(", ");

console.log("");
console.log(`✔ Плагин выложен: ${targetDir}`);
console.log(`  версия ${manifest.version}, ${sizes}`);
console.log(`  файлы: ${copied.join(", ")}`);
if (copiedConfigs.length > 0) console.log(`  конфиги скопированы: ${copiedConfigs.join(", ")}`);
if (copiedAssets.length > 0) console.log(`  ресурсы скопированы: ${copiedAssets.length} файл(ов) в assets/`);
if (keptConfigs.length > 0) {
  console.log(`  конфиги оставлены без изменений (уже были): ${keptConfigs.join(", ")}`);
}
console.log("");
console.log("Дальше в Obsidian:");
console.log(`  Настройки → Сторонние плагины → включить «${manifest.name}»`);
console.log("  Команда «Открыть лист персонажа» или иконка на левой панели.");
console.log("");
