/**
 * Выпуск релиза одной командой.
 *
 *   npm run release -- 0.2.0        # конкретная версия
 *   npm run release -- patch        # patch / minor / major — от текущей версии
 *   npm run release -- 0.2.0 --dry-run   # проверки и сборка без коммита, тега и релиза
 *
 * Что делает по шагам:
 *  1. проверяет чистое рабочее дерево, ветку и что новая версия выше текущей;
 *  2. поднимает версию в `manifest.json`, `package.json`, `package-lock.json`, `versions.json`;
 *  3. `npm run typecheck`, `npm test`, `npm run build`;
 *  4. собирает архив `iolant-charsheet-<версия>.zip` (`manifest.json`, `main.js`, `styles.css`,
 *     `versions.json`, `config/`, `assets/`) в `.release/`;
 *  5. коммит «release <версия>», аннотированный тег `<версия>`, push ветки и тега;
 *  6. создаёт релиз на GitHub и загружает пять файлов: манифест, сборку, стили, версии и архив.
 *
 * Релиз нужен для BRAT: он скачивает из ассетов только `main.js`, `manifest.json` и `styles.css`,
 * а тег обязан совпадать с `version` в манифесте.
 *
 * Токен GitHub берётся из `git credential fill` (Windows GCM или другой helper) и в файлы
 * не попадает. Репозиторий определяется по `origin`.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const releaseDir = path.join(root, ".release");
const files = ["manifest.json", "package.json", "package-lock.json", "versions.json"];

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    ...options,
  });
  if (result.error) fail(`не удалось запустить ${command}: ${result.error.message}`);
  if (result.status !== 0) {
    if (options.allowFail) return result;
    const stderr = (result.stderr || "").trim();
    fail(`${command} ${args.join(" ")} завершился с кодом ${result.status}${stderr ? `\n${stderr}` : ""}`);
  }
  return result;
}

function git(args, options = {}) {
  return run("git", args, { capture: true, ...options });
}

function stdout(command, args) {
  return run(command, args, { capture: true }).stdout.trim();
}

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const writeJson = (file, value) =>
  fs.writeFileSync(path.join(root, file), `${JSON.stringify(value, null, 2)}\n`, "utf8");

function parseVersion(text) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (!match) fail(`версия «${text}» не похожа на 0.2.0 (semver без префикса v)`);
  return match.slice(1).map(Number);
}

function compareVersions(a, b) {
  const [x, y, z] = a;
  const [p, q, r] = b;
  return x - p || y - q || z - r;
}

function bump(current, kind) {
  const [major, minor, patch] = parseVersion(current);
  if (kind === "major") return `${major + 1}.0.0`;
  if (kind === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function githubRepo() {
  const remote = git(["remote", "get-url", "origin"]).stdout.trim();
  const match = /github\.com[:/]+([^/]+)\/(.+?)(?:\.git)?$/.exec(remote);
  if (!match) fail(`origin не похож на GitHub-репозиторий: ${remote}`);
  return { owner: match[1], repo: match[2], remote: remote.replace(/\.git$/, "") };
}

function githubToken() {
  // GCM отвечает на стандартный запрос git-credential; пароль — это и есть токен.
  const result = spawnSync("git", ["credential", "fill"], {
    input: "protocol=https\nhost=github.com\n\n",
    encoding: "utf8",
  });
  const password = (result.stdout || "")
    .split("\n")
    .find((line) => line.startsWith("password="))
    ?.slice("password=".length);
  if (!password) {
    fail("git не отдал пароль для github.com — проверьте credential helper (git credential fill)");
  }
  return password;
}

/* ---------- аргументы ---------- */

const args = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const flags = new Set(process.argv.slice(2).filter((arg) => arg.startsWith("--")));
const dryRun = flags.has("--dry-run");
const skipTests = flags.has("--skip-tests");
for (const flag of flags) {
  if (!["--dry-run", "--skip-tests"].includes(flag)) fail(`неизвестный флаг ${flag}`);
}
if (args.length !== 1) {
  fail("укажите версию: npm run release -- 0.2.0 (или patch / minor / major)\n  флаги: --dry-run, --skip-tests");
}

const manifest = readJson("manifest.json");
const currentVersion = manifest.version;
const requested = args[0];
const version = ["patch", "minor", "major"].includes(requested)
  ? bump(currentVersion, requested)
  : requested;
parseVersion(version);
if (compareVersions(parseVersion(version), parseVersion(currentVersion)) <= 0) {
  fail(`версия ${version} не выше текущей ${currentVersion}`);
}
if (manifest.id !== "iolant-charsheet") {
  fail(`id в manifest.json — «${manifest.id}», а папка плагина и релиз называются iolant-charsheet`);
}

const { owner, repo, remote } = githubRepo();
const branch = stdout("git", ["rev-parse", "--abbrev-ref", "HEAD"]);

console.log(`\nРелиз ${owner}/${repo}: ${currentVersion} → ${version} (ветка ${branch})`);
if (dryRun) console.log("Режим --dry-run: коммита, тега, пуша и релиза не будет.\n");

/* ---------- проверки до изменений ---------- */

if (git(["status", "--porcelain"]).stdout.trim() !== "") {
  fail("рабочее дерево грязное — закоммитьте или уберите изменения (git status)");
}
if (git(["tag", "--list", version]).stdout.trim() !== "") {
  fail(`тег ${version} уже существует`);
}
if (git(["ls-remote", "--tags", "origin", version]).stdout.trim() !== "") {
  fail(`тег ${version} уже есть на origin — выберите версию выше`);
}

/* ---------- версия ---------- */

// В --dry-run версия и архив нужны только для проверки: исходные файлы вернутся как были.
const originals = new Map();
if (dryRun) {
  for (const file of files) originals.set(file, fs.readFileSync(path.join(root, file)));
}

const packageJson = readJson("package.json");
const packageLock = readJson("package-lock.json");
const versions = readJson("versions.json");

manifest.version = version;
packageJson.version = version;
packageLock.version = version;
if (packageLock.packages?.[""]) packageLock.packages[""].version = version;
versions[version] = manifest.minAppVersion;

writeJson("manifest.json", manifest);
writeJson("package.json", packageJson);
writeJson("package-lock.json", packageLock);
writeJson("versions.json", versions);
console.log(`версия ${version} записана в ${files.join(", ")}`);

/* ---------- проверки и сборка ---------- */

if (!skipTests) {
  run("npm", ["run", "typecheck"]);
  run("npm", ["test"]);
}
run("npm", ["run", "build"]);

/* ---------- архив релиза ---------- */

const zipName = `iolant-charsheet-${version}.zip`;
const staging = path.join(releaseDir, version);
fs.rmSync(releaseDir, { recursive: true, force: true });
fs.mkdirSync(staging, { recursive: true });
for (const file of ["manifest.json", "main.js", "styles.css", "versions.json"]) {
  fs.copyFileSync(path.join(root, file), path.join(staging, file));
}
for (const dir of ["config", "assets"]) {
  fs.cpSync(path.join(root, dir), path.join(staging, dir), { recursive: true });
}
const zipPath = path.join(releaseDir, zipName);

// `zip` есть не везде (в WSL его часто нет), поэтому архив собирает Python из стандартной
// библиотеки — без зависимостей и с теми же путями внутри архива.
const zipScript = [
  "import os, sys, zipfile",
  "out, src = sys.argv[1], sys.argv[2]",
  "with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:",
  "    for base, dirs, names in os.walk(src):",
  "        dirs.sort()",
  "        for name in sorted(names):",
  "            full = os.path.join(base, name)",
  "            z.write(full, os.path.relpath(full, src))",
].join("\n");
run("python3", ["-c", zipScript, zipPath, staging]);
console.log(`архив: ${path.relative(root, zipPath)} (${(fs.statSync(zipPath).size / 1024).toFixed(1)} КБ)`);

if (dryRun) {
  for (const [file, bytes] of originals) fs.writeFileSync(path.join(root, file), bytes);
  fs.rmSync(releaseDir, { recursive: true, force: true });
  console.log("\n--dry-run: проверки, сборка и архив прошли; файлы версии и коммит не менялись.\n");
  process.exit(0);
}

/* ---------- коммит, тег, push ---------- */

run("git", ["add", ...files]);
run("git", ["commit", "-m", `release ${version}`]);
run("git", ["tag", "-a", version, "-m", `release ${version}`]);
run("git", ["push", "origin", branch]);
run("git", ["push", "origin", version]);

/* ---------- релиз на GitHub ---------- */

const previousTag = git(["describe", "--tags", "--abbrev=0", `${version}^`], { allowFail: true }).stdout.trim();
// HEAD — коммит выпуска, в список изменений он не нужен.
const range = previousTag ? `${previousTag}..HEAD^` : "HEAD^";
const changes = git(["log", "--pretty=format:- %s (%h)", range]).stdout.trim();

const body = [
  changes ? `## Изменения\n\n${changes}\n` : "",
  [
    "## Установка",
    "",
    "1. «Настройки → Сторонние плагины» → установить и включить **BRAT**.",
    `2. BRAT: *Add Beta Plugin* → \`${owner}/${repo}\` → *Add Plugin*.`,
    "3. Включить «Хроники Иоланта — лист персонажа».",
    "",
    "BRAT скачивает `main.js`, `manifest.json` и `styles.css` — шрифты вшиты в стили,",
    "таблицы в сборку. Редактируемые `config/*.json` входят только в архив:",
    `распакуйте \`${zipName}\` поверх папки плагина, если нужны правки таблиц.`,
  ].join("\n"),
].join("\n");

const token = githubToken();
const api = async (method, url, data, contentType = "application/json") => {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(data ? { "Content-Type": contentType } : {}),
    },
    body: data ? (typeof data === "string" || data instanceof Uint8Array ? data : JSON.stringify(data)) : undefined,
  });
  const text = await response.text();
  if (!response.ok) fail(`GitHub ${method} ${url}: ${response.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
};

const release = await api("POST", `https://api.github.com/repos/${owner}/${repo}/releases`, {
  tag_name: version,
  target_commitish: branch,
  name: version,
  body,
  draft: false,
  prerelease: false,
});
console.log(`релиз: ${release.html_url}`);

const assets = [
  ["manifest.json", "application/json"],
  ["main.js", "text/javascript"],
  ["styles.css", "text/css"],
  ["versions.json", "application/json"],
  [zipName, "application/zip"],
];
for (const [name, contentType] of assets) {
  const file = name === zipName ? zipPath : path.join(root, name);
  const bytes = new Uint8Array(fs.readFileSync(file));
  const uploaded = await api(
    "POST",
    `${release.upload_url.split("{")[0]}?name=${encodeURIComponent(name)}`,
    bytes,
    contentType,
  );
  console.log(`  ${name}: ${uploaded.size} Б`);
}

console.log(`\n✔ ${version} опубликован: ${release.html_url}`);
console.log(`  исходники: ${remote}/tree/${version}\n`);
