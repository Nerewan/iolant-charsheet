import type { App } from "obsidian";
import type { Character, ConfigBundle, EquipmentItem, FeatureEntry } from "../model/types.ts";
import type { StatTotal } from "../calc/stats.ts";
import { el } from "../ui/dom.ts";
import type CharsheetPlugin from "../main.ts";

/** Всё, что нужно листам для отрисовки и правки персонажа. */
export interface SheetContext {
  app: App;
  plugin: CharsheetPlugin;
  character: Character;
  config: ConfigBundle;
  /** итоги характеристик (база + бонусы) */
  stats: Record<string, StatTotal>;
  /** штраф от оглушения (ранения) */
  oglsh: number;
  /** сохранить изменения (с задержкой) */
  save: () => void;
  /** сохранить немедленно и перерисовать лист */
  commit: () => void;
  openFeature: (feature: FeatureEntry, index: number) => void;
  openWeapon: (item: EquipmentItem) => void;
  openArmor: (item: EquipmentItem) => void;
  openFate: () => void;
}

export function section(title: string, cls?: string, ...children: (HTMLElement | string | null | false)[]): HTMLElement {
  const header = el("div", { cls: "cs-section-title", text: title });
  const body = el("div", { cls: "cs-section-body" });
  for (const child of children) {
    if (child === null || child === false) continue;
    body.append(child);
  }
  return el("div", { cls: ["cs-section", cls].filter(Boolean).join(" ") }, header, body);
}

export function labeled(label: string, control: HTMLElement, cls?: string): HTMLElement {
  return el(
    "div",
    { cls: ["cs-field", cls].filter(Boolean).join(" ") },
    el("span", { cls: "cs-field-label", text: label }),
    control,
  );
}

export function valueCell(text: string | number, cls?: string): HTMLElement {
  return el("div", { cls: ["cs-value", cls].filter(Boolean).join(" "), text: String(text) });
}

/** Заглушка для пустого списка. */
export function emptyRow(text: string): HTMLElement {
  return el("div", { cls: "cs-empty", text });
}
