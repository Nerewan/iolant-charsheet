/**
 * Заголовок «Хроники Иоланта» в векторе: сборка контуров в код плагина.
 *
 *   npm run titles               # assets/titles/*.svg → src/ui/title-art.ts
 *   npm run titles -- --retrace  # заново обвести растры из docs/blank/ (нужны magick и potrace)
 *
 * В рантайме плагин не читает SVG-файлы: контуры вкомпилированы в `title-art.ts`,
 * поэтому сборка кладёт в бандл только путь, без fetch и без вложенных ресурсов.
 *
 * `--retrace` — вспомогательный режим для правки исходников: `potrace` не входит
 * в зависимости плагина (нужен только при перерисовке), ставится разово:
 *
 *   npm i --no-save potrace && npm run titles -- --retrace
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const titlesDir = path.join(root, "assets", "titles");
const outFile = path.join(root, "src", "ui", "title-art.ts");

/**
 * Ширина обводки — примерно вдвое больше размера показа: при 3× экране планшета
 * контур остаётся гладким, а мусор от растрового шума уже отсеян уменьшением.
 * `turdSize` выбрасывает крапинки, `tolerance` упрощает кривые.
 */
const SOURCES = [
  {
    art: "title-sheet.svg",
    raster: "docs/blank/page-1-title.png",
    constName: "TITLE_SHEET",
    comment: "Лист «Характеристики»: две строки и росчерк.",
    width: 880,
    turdSize: 14,
    tolerance: 0.25,
  },
  {
    art: "title-compact.svg",
    raster: "docs/blank/pages-title.png",
    constName: "TITLE_PAGE",
    comment: "Листы «Снаряжение», «Лор», «Магия»: одна строка и росчерк.",
    width: 1380,
    turdSize: 20,
    tolerance: 0.25,
  },
];

const retrace = process.argv.includes("--retrace");
const round1 = (value) => Math.round(value * 10) / 10;
const num = (value) => String(round1(Number(value)));

/* ---------- обводка растра (--retrace) ---------- */

function inkMask(raster, png, width) {
  // Полутон фона выравнивается делением на размытие: неровная бумага уходит,
  // полутон штриха остаётся ровным. `-depth 8 -type Grayscale` — чтобы potrace
  // увидел обычный 8-битный PNG, а не 1-битный полутон.
  execFileSync("magick", [
    path.join(root, raster),
    "-colorspace", "gray",
    "-resize", `${width}x`,
    "(", "+clone", "-blur", "0x20", ")",
    "-compose", "divide",
    "-composite",
    "-normalize",
    "-threshold", "50%",
    "-trim",
    "+repage",
    "-depth", "8",
    "-type", "Grayscale",
    "-define", "png:color-type=0",
    png,
  ]);
}

function pathBounds(d) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const push = (x, y) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  const flush = (command, values) => {
    if (command === "M" || command === "L") {
      for (let i = 0; i + 1 < values.length; i += 2) push(values[i], values[i + 1]);
    } else if (command === "C") {
      // Контрольные точки тоже учитываем: кривая может выйти за опорные.
      for (let i = 0; i + 5 < values.length; i += 6) {
        push(values[i], values[i + 1]);
        push(values[i + 2], values[i + 3]);
        push(values[i + 4], values[i + 5]);
      }
    }
  };
  let command = "";
  let values = [];
  for (const token of d.match(/[a-zA-Z]|-?\d+(?:\.\d+)?/g) ?? []) {
    if (/[a-zA-Z]/.test(token)) {
      if (values.length > 0) flush(command, values);
      values = [];
      command = token;
    } else {
      values.push(Number(token));
    }
  }
  if (values.length > 0) flush(command, values);
  return { minX, minY, maxX, maxY };
}

async function retraceAll() {
  let potrace;
  try {
    potrace = await import("potrace");
  } catch {
    fail("для --retrace нужен potrace: npm i --no-save potrace");
  }

  for (const source of SOURCES) {
    const png = path.join(titlesDir, `${path.parse(source.art).name}.mask.png`);
    inkMask(source.raster, png, source.width);

    const raw = await new Promise((resolve, reject) =>
      potrace.trace(
        png,
        {
          threshold: 128,
          turdSize: source.turdSize,
          turnPolicy: potrace.default.Potrace.TURNPOLICY_MINORITY,
          alphaMax: 1,
          optCurve: true,
          optTolerance: source.tolerance,
        },
        (error, svg) => (error ? reject(error) : resolve(svg)),
      ),
    );
    fs.rmSync(png);

    const d = /d="([^"]+)"/.exec(raw)[1].replace(/-?\d+\.\d+/g, num);
    const box = pathBounds(d);
    const viewBox = `0 0 ${num(box.maxX - box.minX)} ${num(box.maxY - box.minY)}`;
    const transform = `translate(${num(-box.minX)} ${num(-box.minY)})`;

    // Высота считается по контуру, поэтому все координаты сдвигаются в 0:
    // так `viewBox` совпадает с видимыми границами штриха и пропорции честные.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">
  <path fill="currentColor" fill-rule="evenodd" transform="${transform}" d="${d}"/>
</svg>
`;
    fs.writeFileSync(path.join(titlesDir, source.art), svg);
    console.log(`обведено: assets/titles/${source.art} (${viewBox})`);
  }
}

/* ---------- сборка контуров в код ---------- */

function readArt(file) {
  const svg = fs.readFileSync(file, "utf8");
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1];
  const pathTag = /<path\b[^>]*>/.exec(svg)?.[0];
  if (!viewBox || !pathTag) fail(`в ${path.relative(root, file)} нет viewBox или path`);
  const d = /\bd="([^"]+)"/.exec(pathTag)?.[1];
  const transform = /\btransform="([^"]+)"/.exec(pathTag)?.[1];
  if (!d) fail(`в ${path.relative(root, file)} у path нет атрибута d`);
  return { viewBox, transform, d };
}

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

if (retrace) await retraceAll();

const parts = [
  "/**",
  " * Контуры заголовка «Хроники Иоланта» для шапки листа.",
  " *",
  " * Файл сгенерирован `npm run titles` из `assets/titles/*.svg` — правьте исходники",
  " * и пересоберите, ручные правки здесь будут перезаписаны.",
  " */",
  "",
  "export interface TitleArt {",
  "  /** `viewBox` контура: пропорции штриха без полей. */",
  "  viewBox: string;",
  "  /** Сдвиг пути к началу координат. */",
  "  transform: string;",
  "  /** Атрибут `d`: только контур, заливается `currentColor`. */",
  "  d: string;",
  "}",
  "",
];

for (const source of SOURCES) {
  const art = readArt(path.join(titlesDir, source.art));
  parts.push(
    `/** ${source.comment} */`,
    `export const ${source.constName}: TitleArt = {`,
    `  viewBox: ${JSON.stringify(art.viewBox)},`,
    `  transform: ${JSON.stringify(art.transform ?? "")},`,
    `  d: ${JSON.stringify(art.d)},`,
    "};",
    "",
  );
  console.log(`${source.constName}: ${art.viewBox}, d ${art.d.length} символов`);
}

fs.writeFileSync(outFile, parts.join("\n"));
console.log(`собрано: ${path.relative(root, outFile)}`);
