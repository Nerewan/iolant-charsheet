import { el, hint, numberInput, textInput, iconButton, selectField } from "../ui/dom.ts";
import { bar, barTool, page, panel, sheetHeader } from "../ui/sheet.ts";
import type { SheetContext } from "./common.ts";
import { defaultEquipmentItem } from "../model/character.ts";
import { PromptModal } from "../ui/modals.ts";
import type { EquipmentItem } from "../model/types.ts";

/** Строк в каждой из двух таблиц снаряжения (как на бланке). */
const GEAR_ROWS = 24;
/** Сколько строк «Иного» показывать всегда. */
const MISC_ROWS = 5;

export function renderEquipment(ctx: SheetContext): HTMLElement {
  const c = ctx.character;

  return page(
    "cs-sheet-equipment",
    sheetHeader(
      [
        { label: "Имя", value: c.name, onChange: (v) => (c.name = v), onCommit: () => ctx.commit(), wide: true },
      ],
      "page",
      { plain: true },
    ),
    el(
      "div",
      { cls: "cs-equipment-top" },
      el("div", { cls: "cs-equipment-col" }, renderMoney(ctx), renderMisc(ctx)),
      el("div", { cls: "cs-equipment-col" }, renderPlaces(ctx)),
    ),
    renderGear(ctx),
  );
}

/* ---------- Деньги ---------- */

function renderMoney(ctx: SheetContext): HTMLElement {
  const money = ctx.character.money;
  const cell = (label: string, value: number, set: (v: number) => void) =>
    el(
      "div",
      { cls: "cs-money-cell" },
      el("span", { cls: "cs-line-label", text: label }),
      el(
        "div",
        { cls: "cs-money-box" },
        numberInput(value, (v) => {
          set(v);
          ctx.save();
        }, { onCommit: () => ctx.commit(), min: 0 }),
      ),
    );

  return el(
    "div",
    { cls: "cs-block" },
    bar("Деньги", [
      barTool("?", "1 марка = 20 ортов = 720 пфеннигов; 1 орт = 36 пфеннигов", () => undefined),
    ]),
    panel(
      el(
        "div",
        { cls: "cs-money" },
        cell("Марки", money.marks, (v) => (money.marks = v)),
        cell("Орты", money.orts, (v) => (money.orts = v)),
        cell("Пфенниги", money.pfennigs, (v) => (money.pfennigs = v)),
      ),
      el("div", { cls: "cs-money-rate", text: "1 марка = 20 ортов = 720 пфеннигов" }),
    ),
  );
}

/* ---------- Иное ---------- */

function renderMisc(ctx: SheetContext): HTMLElement {
  const misc = ctx.character.misc;
  while (misc.length < MISC_ROWS) misc.push("");
  return el(
    "div",
    { cls: "cs-block" },
    bar("Иное"),
    el("div", { cls: "cs-misc" }, ...misc.map((value, index) => renderMiscRow(ctx, index, value))),
  );
}

function renderMiscRow(ctx: SheetContext, index: number, value: string): HTMLElement {
  const misc = ctx.character.misc;
  return el(
    "div",
    { cls: "cs-misc-row" },
    textInput(value, (v) => {
      misc[index] = v;
      ctx.save();
    }, { onCommit: () => ctx.commit(), placeholder: index < MISC_ROWS ? "" : "Особая вещь" }),
    iconButton("✕", "Очистить строку", () => {
      misc[index] = "";
      ctx.commit();
    }),
  );
}

/* ---------- Памятка по местам ---------- */

function renderPlaces(ctx: SheetContext): HTMLElement {
  const c = ctx.character;
  const list = el("div", { cls: "cs-places" });

  for (const place of ctx.config.places.places) {
    list.append(
      el(
        "div",
        { cls: "cs-place-row" },
        el("span", { cls: "cs-place-code", text: place.code }),
        hint(el("span", { cls: "cs-place-name", text: place.name }), place.name),
      ),
    );
  }

  for (const place of c.places) {
    list.append(
      el(
        "div",
        { cls: "cs-place-row cs-place-row--custom" },
        el("span", { cls: "cs-place-code", text: place }),
        el("span", { cls: "cs-place-name", text: "своё обозначение" }),
        iconButton("✕", "Удалить обозначение", () => {
          c.places = c.places.filter((p) => p !== place);
          ctx.commit();
        }),
      ),
    );
  }

  const input = textInput("", () => {}, { placeholder: "Свой код" });
  const add = el(
    "button",
    {
      cls: "cs-icon-btn",
      text: "+",
      on: {
        click: () => {
          const value = input.value.trim();
          if (!value || c.places.includes(value)) return;
          c.places.push(value);
          ctx.commit();
        },
      },
    },
  );
  hint(add, "Добавить своё обозначение места хранения");

  return el(
    "div",
    { cls: "cs-block cs-block--places" },
    bar("Памятка по местам", [
      barTool("?", ctx.config.places.hint ?? "В один карман — только один предмет", () => undefined),
    ]),
    panel(list, el("div", { cls: "cs-inline" }, input, add)),
  );
}

/* ---------- Снаряжение ---------- */

function placeOptions(ctx: SheetContext): { value: string; label: string }[] {
  const options = ctx.config.places.places.map((place) => ({ value: place.code, label: place.code }));
  for (const place of ctx.character.places) {
    if (!options.some((o) => o.value === place)) options.push({ value: place, label: place });
  }
  return options;
}

function renderGear(ctx: SheetContext): HTMLElement {
  const items = ctx.character.equipment;

  return el(
    "div",
    { cls: "cs-block cs-block--gear" },
    bar("Снаряжение", [
      barTool("+", "Добавить предмет", () => addItem(ctx, "item")),
      barTool("⚔", "Добавить оружие", () => addItem(ctx, "weapon")),
      barTool("🛡", "Добавить броню", () => addItem(ctx, "armor")),
    ]),
    el(
      "div",
      { cls: "cs-gear" },
      renderGearTable(ctx, items.slice(0, GEAR_ROWS)),
      renderGearTable(ctx, items.slice(GEAR_ROWS, GEAR_ROWS * 2)),
    ),
  );
}

function renderGearTable(ctx: SheetContext, items: EquipmentItem[]): HTMLElement {
  const table = el("div", { cls: "cs-gear-table" });
  for (let row = 0; row < GEAR_ROWS; row += 1) {
    const item = items[row];
    table.append(item ? renderGearRow(ctx, item) : renderEmptyRow());
  }
  return table;
}

function renderEmptyRow(): HTMLElement {
  return el(
    "div",
    { cls: "cs-gear-row cs-gear-row--empty" },
    el("span", { cls: "cs-gear-place" }),
    el("span", { cls: "cs-gear-name" }),
  );
}

function renderGearRow(ctx: SheetContext, item: EquipmentItem): HTMLElement {
  const nameInput = textInput(item.name, (v) => {
    item.name = v;
    ctx.save();
  }, { onCommit: () => ctx.commit(), placeholder: "Название предмета" });

  const placeSelect = selectField(item.place, placeOptions(ctx), (value) => {
    item.place = value;
    ctx.commit();
  }, { cls: "cs-place-select" });

  const details = hint(
    iconButton("ⓘ", item.details || "Подробности о месте хранения", () => {
      new PromptModal(
        ctx.app,
        "Подробности о месте хранения",
        item.details,
        (value) => {
          item.details = value;
          ctx.commit();
        },
        true,
      ).open();
    }),
    item.details || "Подробности о месте хранения",
  );

  const params =
    item.kind === "weapon"
      ? iconButton("⚙", "Параметры оружия", () => ctx.openWeapon(item))
      : item.kind === "armor"
        ? iconButton("⚙", "Параметры брони", () => ctx.openArmor(item))
        : el("span");

  return el(
    "div",
    { cls: "cs-gear-row" },
    placeSelect,
    el(
      "div",
      { cls: "cs-gear-name" },
      nameInput,
      params,
    ),
    el(
      "span",
      { cls: "cs-gear-marks" },
      details,
      iconButton("✕", "Удалить предмет", () => {
        ctx.character.equipment = ctx.character.equipment.filter((entry) => entry.id !== item.id);
        ctx.commit();
      }),
    ),
  );
}

function addItem(ctx: SheetContext, kind: "item" | "weapon" | "armor"): void {
  const items = ctx.character.equipment;
  if (kind === "weapon") {
    const item = defaultEquipmentItem("Новое оружие", "weapon", ctx.config);
    items.push(item);
    ctx.commit();
    ctx.openWeapon(item);
    return;
  }
  if (kind === "armor") {
    const item = defaultEquipmentItem("Новая броня", "armor", ctx.config);
    items.push(item);
    ctx.commit();
    ctx.openArmor(item);
    return;
  }
  items.push(defaultEquipmentItem("", "item"));
  ctx.commit();
}
