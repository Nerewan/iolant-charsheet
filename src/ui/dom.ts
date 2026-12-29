import { setTooltip } from "obsidian";

export type Child = Node | string | number | null | undefined | false;

export interface ElOptions {
  cls?: string | string[];
  text?: string;
  title?: string;
  attr?: Record<string, string | number | boolean | null | undefined>;
  style?: Record<string, string>;
  on?: Record<string, (ev: Event) => void>;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts: ElOptions = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts.cls) node.className = Array.isArray(opts.cls) ? opts.cls.join(" ") : opts.cls;
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.title) node.setAttribute("title", opts.title);
  if (opts.attr) {
    for (const [key, value] of Object.entries(opts.attr)) {
      if (value === null || value === undefined || value === false) continue;
      node.setAttribute(key, String(value));
    }
  }
  if (opts.style) {
    node.setAttribute(
      "style",
      Object.entries(opts.style)
        // ключи задаются в camelCase, а в атрибуте style нужен kebab-case
        .map(([key, value]) => `${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${value}`)
        .join(";"),
    );
  }
  if (opts.on) {
    for (const [event, handler] of Object.entries(opts.on)) {
      node.addEventListener(event, handler);
    }
  }
  appendChildren(node, children);
  return node;
}

export function appendChildren(node: HTMLElement, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.append(String(child));
    } else {
      node.append(child);
    }
  }
}

/** Подсказка при наведении (на мобильном показывается по долгому нажатию средствами Obsidian). */
export function hint<T extends HTMLElement>(target: T, text: string): T {
  setTooltip(target, text);
  target.classList.add("cs-hint");
  return target;
}

export interface FieldOptions {
  cls?: string | string[];
  placeholder?: string;
  title?: string;
  /** вызвать сохранение после ввода (по изменению) */
  onCommit?: () => void;
  min?: number;
  max?: number;
  step?: number;
  readonly?: boolean;
}

export function numberInput(
  value: number,
  onChange: (value: number) => void,
  options: FieldOptions = {},
): HTMLInputElement {
  const input = el("input", {
    cls: ["cs-num", ...(Array.isArray(options.cls) ? options.cls : options.cls ? [options.cls] : [])],
    attr: {
      type: "number",
      placeholder: options.placeholder,
      min: options.min,
      max: options.max,
      step: options.step,
      readonly: options.readonly,
    },
  });
  input.value = String(value);
  if (options.title) hint(input, options.title);
  input.addEventListener("input", () => {
    const parsed = Number(input.value.replace(",", "."));
    onChange(Number.isFinite(parsed) ? parsed : 0);
  });
  if (options.onCommit) input.addEventListener("change", options.onCommit);
  return input;
}

export function textInput(
  value: string,
  onChange: (value: string) => void,
  options: FieldOptions = {},
): HTMLInputElement {
  const input = el("input", {
    cls: ["cs-text", ...(Array.isArray(options.cls) ? options.cls : options.cls ? [options.cls] : [])],
    attr: { type: "text", placeholder: options.placeholder, readonly: options.readonly },
  });
  input.value = value;
  if (options.title) hint(input, options.title);
  input.addEventListener("input", () => onChange(input.value));
  if (options.onCommit) input.addEventListener("change", options.onCommit);
  return input;
}

export function textArea(
  value: string,
  onChange: (value: string) => void,
  options: FieldOptions = {},
): HTMLTextAreaElement {
  const area = el("textarea", {
    cls: ["cs-textarea", ...(Array.isArray(options.cls) ? options.cls : options.cls ? [options.cls] : [])],
    attr: { placeholder: options.placeholder, rows: 2 },
  });
  area.value = value;
  area.addEventListener("input", () => onChange(area.value));
  if (options.onCommit) area.addEventListener("change", options.onCommit);
  return area;
}

export function selectField(
  value: string,
  values: { value: string; label: string }[],
  onChange: (value: string) => void,
  options: FieldOptions = {},
): HTMLSelectElement {
  const select = el("select", {
    cls: ["cs-select", ...(Array.isArray(options.cls) ? options.cls : options.cls ? [options.cls] : [])],
  });
  for (const entry of values) {
    const option = el("option", { text: entry.label, attr: { value: entry.value } });
    if (entry.value === value) option.selected = true;
    select.append(option);
  }
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

export function checkbox(
  value: boolean,
  onChange: (value: boolean) => void,
  title?: string,
): HTMLInputElement {
  const input = el("input", { cls: "cs-check", attr: { type: "checkbox" } });
  input.checked = value;
  if (title) hint(input, title);
  input.addEventListener("change", () => onChange(input.checked));
  return input;
}

export function button(label: string, onClick: () => void, cls?: string): HTMLButtonElement {
  return el("button", { cls: ["cs-btn", cls].filter(Boolean).join(" "), text: label, on: { click: onClick } });
}

export function iconButton(label: string, title: string, onClick: () => void): HTMLButtonElement {
  const btn = el("button", { cls: "cs-icon-btn", text: label, on: { click: onClick } });
  hint(btn, title);
  return btn;
}
