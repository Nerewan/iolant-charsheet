/**
 * Примитивы вёрстки листа: страница A4, шапка с логотипом, плашки заголовков,
 * строки с линиями, квадраты и всплывающие панели.
 *
 * Все размеры в пикселях рассчитаны на страницу 794×1123 (A4 при 96 dpi);
 * масштабирование под ширину окна делает `attachScaler` в `views/sheetView.ts`.
 */

import { el, type Child, type FieldOptions, hint, numberInput } from "./dom.ts";
import { TITLE_PAGE, TITLE_SHEET, type TitleArt } from "./title-art.ts";

/** Ширина страницы A4 при 96 dpi. */
export const PAGE_WIDTH = 794;
/** Высота страницы A4 при 96 dpi. */
export const PAGE_HEIGHT = 1123;

/** Новый лист A4. */
export function page(cls: string, ...children: Child[]): HTMLElement {
  return el("div", { cls: ["cs-page", cls].filter(Boolean).join(" ") }, ...children);
}

/* ---------- Шапка ---------- */

export interface HeaderField {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onCommit?: () => void;
  /** Поле занимает всю ширину сетки шапки — отдельной строкой (Имя, Прозвище). */
  wide?: boolean;
}

export interface HeaderOptions {
  /** Поля без подчёркивания и рамки: выглядят как обычный текст на бумаге. */
  plain?: boolean;
}

/**
 * Какой заголовок рисовать в шапке: свой у листа «Характеристики»
 * (две строки и росчерк), общий у остальных листов (одна строка и росчерк).
 */
export type LogoVariant = "sheet" | "page";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Заголовок «Хроники Иоланта» — векторный контур из `assets/titles/`.
 *
 * Размеры задаёт CSS (`.cs-logo`, `.cs-brand--page .cs-logo`), пропорции — `viewBox`:
 * на планшете и телефоне контур масштабируется как часть бумаги и не зависит
 * от разрешения экрана. Цвет — `currentColor`, то есть `--cs-ink` листа.
 */
export function logo(variant: LogoVariant = "page"): HTMLElement {
  const art: TitleArt = variant === "sheet" ? TITLE_SHEET : TITLE_PAGE;

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "cs-logo-svg");
  svg.setAttribute("viewBox", art.viewBox);
  svg.setAttribute("preserveAspectRatio", "xMinYMin meet");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Хроники Иоланта");
  svg.setAttribute("focusable", "false");

  const path = document.createElementNS(SVG_NS, "path");
  if (art.transform) path.setAttribute("transform", art.transform);
  path.setAttribute("d", art.d);
  // Заливка — цветом текста, даже если тема красит `svg` через `fill`.
  path.setAttribute("fill", "currentColor");
  // Без evenodd затягиваются внутренности «о», «д», «а» и петля росчерка.
  path.setAttribute("fill-rule", "evenodd");
  svg.append(path);

  return el("div", { cls: "cs-logo" }, svg);
}

/** Шапка листа: заголовок слева, поля справа. */
export function sheetHeader(
  fields: HeaderField[],
  variant: LogoVariant = "page",
  options: HeaderOptions = {},
): HTMLElement {
  const grid = el("div", {
    cls: ["cs-brand-fields", options.plain ? "cs-brand-fields--plain" : ""].filter(Boolean).join(" "),
  });
  for (const field of fields) {
    const input = el("input", {
      cls: ["cs-line-input", options.plain ? "cs-plain-input" : ""].filter(Boolean).join(" "),
      attr: { type: "text" },
      on: {
        input: (ev) => field.onChange((ev.target as HTMLInputElement).value),
        ...(field.onCommit ? { change: () => field.onCommit?.() } : {}),
      },
    });
    input.value = field.value;
    grid.append(
      el(
        "div",
        {
          cls: [
            "cs-line-field",
            field.wide ? "cs-line-field--wide" : "",
            options.plain ? "cs-plain-field" : "",
          ]
            .filter(Boolean)
            .join(" "),
        },
        el("span", { cls: "cs-line-label", text: field.label }),
        input,
      ),
    );
  }

  return el(
    "div",
    { cls: `cs-brand cs-brand--${variant}` },
    logo(variant),
    grid,
  );
}

/* ---------- Плашки и панели ---------- */

/** Тёмная плашка заголовка. */
export function bar(title: string, tools: Child[] = []): HTMLElement {
  return el(
    "div",
    { cls: "cs-bar" },
    el("span", { cls: "cs-bar-title", text: title }),
    tools.length > 0 ? el("div", { cls: "cs-bar-tools" }, ...tools) : null,
  );
}

/** Кнопка в плашке. */
export function barTool(label: string, title: string, onClick: () => void): HTMLButtonElement {
  const node = el("button", { cls: "cs-tool", text: label, on: { click: () => onClick() } });
  return hint(node, title);
}

/** Серая панель. */
export function panel(...children: Child[]): HTMLElement {
  return el("div", { cls: "cs-panel" }, ...children);
}

/** Серая панель без больших отступов — для плотных сеток (характеристики, ресурсы). */
export function panelTight(...children: Child[]): HTMLElement {
  return el("div", { cls: "cs-panel cs-panel--tight" }, ...children);
}

/** Кнопки раздела, появляются при наведении на лист. */
export function pageActions(...buttons: Child[]): HTMLElement {
  return el("div", { cls: "cs-actions" }, ...buttons);
}

/* ---------- Поля ---------- */

/** Строка «подпись — линия ввода». */
export function lineField(
  label: string,
  value: string,
  onChange: (value: string) => void,
  options: FieldOptions = {},
): HTMLElement {
  const input = el("input", {
    cls: ["cs-line-input", options.cls].filter(Boolean).join(" "),
    attr: { type: "text", placeholder: options.placeholder },
    on: { input: (ev) => onChange((ev.target as HTMLInputElement).value) },
  });
  input.value = value;
  if (options.onCommit) input.addEventListener("change", options.onCommit);
  return el("div", { cls: "cs-line-field" }, el("span", { cls: "cs-line-label", text: label }), input);
}

/** Квадрат со значением (число, текст или поле ввода). Подпись — под квадратом, как в бланке. */
export function square(label: string, body: Child, note?: string, cls?: string): HTMLElement {
  // Название ресурса — над полем, подпись о подсчёте — под ним.
  return el(
    "div",
    { cls: "cs-square" },
    el("span", { cls: "cs-square-label", text: label }),
    el("div", { cls: ["cs-square-box", cls].filter(Boolean).join(" ") }, body),
    note ? el("span", { cls: "cs-square-note", text: note }) : null,
  );
}

/** Квадрат с полем ввода числа. */
export function numberSquare(
  label: string,
  value: number,
  onChange: (value: number) => void,
  options: FieldOptions & { note?: string } = {},
): HTMLElement {
  const input = numberInput(value, onChange, options);
  input.classList.add("cs-square-input");
  return square(label, input, options.note);
}

/** Кнопка-квадрат: значение по центру, клик открывает подробности. */
export function valueSquare(label: string, value: string, onClick?: () => void, note?: string): HTMLElement {
  const box = el("div", {
    cls: ["cs-square-box", onClick ? "cs-square-box--button" : ""].filter(Boolean).join(" "),
    text: value,
  });
  if (onClick) box.addEventListener("click", onClick);
  return square(label, box, note);
}

/* ---------- Всплывающие панели ---------- */

export interface Popover {
  root: HTMLElement;
  close: () => void;
  toggle: () => void;
}

/** Открытые окна: перерисовка листа должна снимать их, не трогая сохранение. */
const openPopovers = new Set<() => void>();

/**
 * Закрыть все мини-окна без `onClose`: лист перерисовывается заново,
 * поэтому применять нечего, а окна от старой вёрстки держать не нужно.
 */
export function clearPopovers(): void {
  for (const dismiss of Array.from(openPopovers)) dismiss();
  openPopovers.clear();
}

/** Слой поверх интерфейса Obsidian: окна не масштабируются вместе с листом. */
function popoverLayer(doc: Document): HTMLElement {
  const existing = doc.body.querySelector<HTMLElement>(".cs-pop-layer");
  if (existing) return existing;
  const layer = doc.createElement("div");
  layer.className = "cs-pop-layer";
  doc.body.append(layer);
  return layer;
}

/**
 * Мини-окно листа: живёт в слое поверх интерфейса и открывается по центру экрана,
 * поэтому не зависит от масштаба листа и от места якоря.
 * `host` нужен только чтобы взять документ (всплывающее окно Obsidian).
 */
export function createPopover(
  host: HTMLElement,
  build: (root: HTMLElement) => void,
  onClose?: () => void,
): Popover {
  const doc = host.ownerDocument ?? document;
  const root = el("div", { cls: "cs-pop", attr: { hidden: true, tabindex: "-1" } });
  build(root);

  // Клик мимо окна закрывает его с применением введённого (onClose → commit).
  // Тот же клик по триггеру не должен тут же открыть окно заново: помечаем,
  // что окно закрыто этим нажатием, и гасим следующий toggle того же клика.
  let closedByPointer = false;
  let resetTimer: number | null = null;
  let listening = false;

  const isOpen = (): boolean => root.isConnected && !root.hasAttribute("hidden");

  function startListening(): void {
    if (listening) return;
    listening = true;
    // Фаза перехвата: окно закрывается, даже если обработчик ниже остановил всплытие.
    doc.addEventListener("pointerdown", onDocumentPointerDown, true);
  }

  function stopListening(): void {
    if (!listening) return;
    listening = false;
    doc.removeEventListener("pointerdown", onDocumentPointerDown, true);
  }

  /** Убрать окно со слоя, ничего не сохраняя. */
  const dismiss = () => {
    stopListening();
    openPopovers.delete(dismiss);
    root.setAttribute("hidden", "true");
    root.remove();
  };

  const close = () => {
    if (!isOpen()) return;
    dismiss();
    onClose?.();
  };

  function onDocumentPointerDown(event: PointerEvent): void {
    if (!isOpen()) {
      stopListening();
      return;
    }
    const target = event.target;
    if (target instanceof Node && root.contains(target)) return;
    closedByPointer = true;
    close();
    if (resetTimer !== null) window.clearTimeout(resetTimer);
    // click того же нажатия приходит после pointerdown — сбрасываем флаг позже него.
    resetTimer = window.setTimeout(() => {
      resetTimer = null;
      closedByPointer = false;
    }, 0);
  }

  const toggle = () => {
    if (isOpen()) {
      close();
      return;
    }
    if (closedByPointer) {
      // Это тот же клик, который только что закрыл окно, — не открываем снова.
      closedByPointer = false;
      if (resetTimer !== null) {
        window.clearTimeout(resetTimer);
        resetTimer = null;
      }
      return;
    }
    popoverLayer(doc).append(root);
    root.removeAttribute("hidden");
    openPopovers.add(dismiss);
    startListening();
    // Фокус в окне: так работает Esc, а ввод идёт в поля мини-окна.
    root.focus({ preventScroll: true });
  };

  root.addEventListener("keydown", (ev) => {
    if ((ev as KeyboardEvent).key === "Escape") close();
  });

  return { root, close, toggle };
}
/** Строка панели «подпись — управление». */
export function popRow(label: string, ...controls: Child[]): HTMLElement {
  return el("div", { cls: "cs-pop-row" }, el("span", { cls: "cs-pop-label", text: label }), ...controls);
}

/** Маленькая кнопка для панелей. */
export function miniButton(label: string, onClick: () => void, title?: string): HTMLButtonElement {
  const node = el("button", { cls: "cs-btn cs-btn-small", text: label, on: { click: onClick } });
  return title ? hint(node, title) : node;
}
