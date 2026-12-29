/**
 * Примитивы вёрстки листа: страница A4, шапка с логотипом, плашки заголовков,
 * строки с линиями, квадраты и всплывающие панели.
 *
 * Все размеры в пикселях рассчитаны на страницу 794×1123 (A4 при 96 dpi);
 * масштабирование под ширину окна делает `attachScaler` в `views/sheetView.ts`.
 */

import { el, type Child, type FieldOptions, hint, numberInput } from "./dom.ts";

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

/** Логотип «Хроники Иоланта» с росчерком. */
export function logo(): HTMLElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "cs-logo-swash");
  svg.setAttribute("viewBox", "0 0 300 14");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M3 9c38-4 68 2 108 0 30-1.5 58-3 88 0 30 2 62 3 98 1");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2.4");
  path.setAttribute("stroke-linecap", "round");
  svg.append(path);

  return el(
    "div",
    { cls: "cs-logo" },
    el("div", { cls: "cs-logo-text", text: "Хроники Иоланта" }),
    svg,
  );
}

/** Шапка листа: логотип слева, поля справа. */
export function sheetHeader(
  fields: HeaderField[],
  compact = false,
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
    { cls: ["cs-brand", compact ? "cs-brand--compact" : ""].filter(Boolean).join(" ") },
    logo(),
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

/**
 * Панель, которая появляется рядом с якорем внутри `container`
 * (позиционирование абсолютное, координаты от контейнера).
 */
export function createPopover(
  container: HTMLElement,
  build: (root: HTMLElement) => void,
  onClose?: () => void,
): Popover {
  const root = el("div", { cls: "cs-pop", attr: { hidden: true } });
  build(root);
  container.append(root);

  const close = () => {
    if (root.hasAttribute("hidden")) return;
    root.setAttribute("hidden", "true");
    onClose?.();
  };
  const toggle = () => {
    if (root.hasAttribute("hidden")) root.removeAttribute("hidden");
    else close();
  };

  root.addEventListener("pointerdown", (ev) => ev.stopPropagation());
  container.addEventListener("pointerdown", (ev) => {
    if (!root.hasAttribute("hidden") && ev.target instanceof Node && !root.contains(ev.target)) close();
  });
  root.addEventListener("keydown", (ev) => {
    if ((ev as KeyboardEvent).key === "Escape") close();
  });

  return { root, close, toggle };
}

/**
 * Ставит панель под якорем, не выходя за правый край контейнера.
 * В узком контейнере (строка навыка, строка характеристики) панель шире его,
 * поэтому ей разрешено выходить вправо: она остаётся под якорем.
 * Если снизу до края листа места нет (нижние строки навыков), панель раскрывается
 * вверх — лист от этого не удлиняется.
 */
export function placePopover(pop: Popover, anchor: HTMLElement, container: HTMLElement): void {
  const rect = anchor.getBoundingClientRect();

  // Скрытую панель нельзя измерить: показываем её на один кадр невидимой.
  const wasHidden = pop.root.hasAttribute("hidden");
  if (wasHidden) {
    pop.root.style.visibility = "hidden";
    pop.root.removeAttribute("hidden");
  }
  const width = pop.root.offsetWidth || 170;
  const height = pop.root.offsetHeight;

  // Координаты панели отсчитываются от её offsetParent (строка, блок), а место
  // проверяем по всему листу: снизу может не хватить высоты даже при высоком блоке.
  const parent = (pop.root.offsetParent as HTMLElement | null) ?? container;
  const base = parent.getBoundingClientRect();
  const page = (container.closest(".cs-page") ?? container).getBoundingClientRect();

  const maxLeft = base.width >= width + 40 ? base.width - width - 2 : base.width - 40;
  const left = Math.max(0, Math.min(rect.left - base.left, maxLeft));

  let top = rect.bottom - base.top + 3;
  const below = page.bottom - rect.bottom - 3;
  if (height > below) {
    const above = rect.top - base.top - height - 3;
    const minTop = page.top - base.top + 2;
    top = above >= minTop ? above : Math.max(0, page.bottom - base.top - height - 3);
  }

  pop.root.style.left = `${left}px`;
  pop.root.style.top = `${top}px`;

  if (wasHidden) {
    pop.root.style.visibility = "";
    pop.root.setAttribute("hidden", "true");
  }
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
