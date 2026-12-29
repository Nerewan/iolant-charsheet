import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

/**
 * Проверки документации: правила не должны дублировать таблицы из `config/*.json`,
 * а `AGENTS.md` — снова разрастаться до полной спецификации.
 */

const pluginDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configDir = path.join(pluginDir, "config");
const rulesDir = path.join(pluginDir, "docs", "rules");
const agentsPath = path.resolve(pluginDir, "..", "..", "..", "AGENTS.md");
const readmePath = path.join(pluginDir, "README.md");

const read = (file: string): string => readFileSync(file, "utf8");
const configFiles = readdirSync(configDir)
  .filter((file) => file.endsWith(".json"))
  .sort();
const ruleFiles = readdirSync(rulesDir)
  .filter((file) => file.endsWith(".md"))
  .sort();

const agents = read(agentsPath);
const readme = read(readmePath);

function collectNames(value: unknown, out: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectNames(item, out);
    return;
  }
  if (typeof value !== "object" || value === null) return;
  for (const [key, child] of Object.entries(value)) {
    if (key === "name" && typeof child === "string" && child.length > 1) out.add(child);
    else collectNames(child, out);
  }
}

const configNames = new Map<string, string[]>();
for (const file of configFiles) {
  const names = new Set<string>();
  collectNames(JSON.parse(read(path.join(configDir, file))), names);
  configNames.set(file, [...names]);
}

test("каждый конфиг упомянут в правилах ссылкой config/<файл>", () => {
  const rules = ruleFiles.map((file) => read(path.join(rulesDir, file))).join("\n");
  const missing = configFiles.filter((file) => !rules.includes(`config/${file}`));
  assert.deepEqual(missing, [], `в docs/rules нет ссылок на: ${missing.join(", ")}`);
});

test("README перечисляет все конфиги по именам файлов", () => {
  const missing = configFiles.filter((file) => !readme.includes(file));
  assert.deepEqual(missing, [], `в README нет строки про: ${missing.join(", ")}`);
});

test("каждый файл правил указан в AGENTS.md", () => {
  const missing = ruleFiles.filter((file) => !agents.includes(`docs/rules/${file}`));
  assert.deepEqual(missing, [], `в AGENTS.md нет ссылок на: ${missing.join(", ")}`);
});

test("правила не переписывают таблицы из config/*.json", () => {
  const docs = new Map<string, string>([
    ["AGENTS.md", agents],
    ["README.md", readme],
    ...ruleFiles.map((file) => [`docs/rules/${file}`, read(path.join(rulesDir, file))] as const),
  ]);
  for (const [docName, text] of docs) {
    for (const [configFile, names] of configNames) {
      if (names.length < 5) continue;
      const found = names.filter((name) => text.includes(name));
      const threshold = Math.ceil(names.length * 0.6);
      assert.ok(
        found.length < threshold,
        `${docName}: ${found.length} из ${names.length} названий из ${configFile} — ` +
          `похоже на копию таблицы, оставь ссылку на config/${configFile}`,
      );
    }
  }
});

test("все ресурсы из styles.css лежат в плагине", () => {
  // Data-URI содержат вложенные url(...), поэтому сначала вырезаем их целиком.
  const styles = read(path.join(pluginDir, "styles.css")).replace(
    /url\(\s*["']?data:[\s\S]*?["']?\s*\)/g,
    "",
  );
  const urls = [...styles.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)]
    .map((match) => match[1].trim())
    .filter((url) => !/^(data:|https?:|#)/.test(url));
  const missing = urls.filter((url) => !existsSync(path.join(pluginDir, url)));
  assert.deepEqual(missing, [], `styles.css ссылается на отсутствующие файлы: ${missing.join(", ")}`);
});

test("шрифты бланка объявлены в styles.css", () => {
  const styles = read(path.join(pluginDir, "styles.css"));
  assert.ok(styles.includes('font-family: "Iolanta Unicase"'), "нет @font-face для «Iolanta Unicase»");
  for (const weight of ["400", "600", "700"]) {
    assert.ok(
      styles.includes("font-family: \"Iolanta Unicase\";") && styles.includes(`font-weight: ${weight};`),
      `нет начертания ${weight} у «Iolanta Unicase»`,
    );
  }
  const variables = [...styles.matchAll(/--cs-(?:title|body|text)[^;]*;/g)].map((m) => m[0]).join("\n");
  assert.ok(variables.includes("Iolanta Unicase"), "в переменных типографики нет «Iolanta Unicase»");
  assert.ok(existsSync(path.join(pluginDir, "assets", "fonts", "OFL.txt")), "нет текста лицензии OFL");
});

test("AGENTS.md остаётся картой, а не спецификацией", () => {
  const lines = agents.split(/\r?\n/).length;
  const bytes = Buffer.byteLength(agents, "utf8");
  assert.ok(lines <= 60, `AGENTS.md вырос до ${lines} строк — подробности место в docs/rules`);
  assert.ok(bytes <= 4 * 1024, `AGENTS.md вырос до ${bytes} байт — подробности место в docs/rules`);
});
