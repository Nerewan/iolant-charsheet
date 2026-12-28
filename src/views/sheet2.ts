import { el, hint, numberInput, textInput, button, iconButton, selectField } from "../ui/dom.ts";
import { section, labeled, emptyRow, type SheetContext } from "./common.ts";
import { defaultEquipmentItem } from "../model/character.ts";
import { PromptModal } from "../ui/modals.ts";
import type { EquipmentItem } from "../model/types.ts";

export function renderSheet2(ctx: SheetContext): HTMLElement {
  return el(
    "div",
    { cls: "cs-sheet cs-sheet-2" },
    renderHeader(ctx),
    el("div", { cls: "cs-columns" }, renderMoney(ctx), renderMisc(ctx), renderPlaces(ctx)),
    renderEquipment(ctx),
  );
}

function renderHeader(ctx: SheetContext): HTMLElement {
  const c = ctx.character;
  return section(
    "Персонаж",
    "cs-section-header",
    labeled(
      "Имя",
      textInput(c.name, (v) => {
        c.name = v;
        ctx.save();
      }, { onCommit: () => ctx.commit() }),
    ),
  );
}

function renderMoney(ctx: SheetContext): HTMLElement {
  const money = ctx.character.money;
  const grid = el(
    "div",
    { cls: "cs-money-grid" },
    labeled("Марки", numberInput(money.marks, (v) => {
      money.marks = v;
      ctx.save();
    }, { onCommit: () => ctx.commit(), min: 0 })),
    labeled("Орты", numberInput(money.orts, (v) => {
      money.orts = v;
      ctx.save();
    }, { onCommit: () => ctx.commit(), min: 0 })),
    labeled("Пфенниги", numberInput(money.pfennigs, (v) => {
      money.pfennigs = v;
      ctx.save();
    }, { onCommit: () => ctx.commit(), min: 0 })),
  );
  return section(
    "Деньги",
    "cs-section-money",
    hint(el("div", { cls: "cs-muted", text: "1 марка = 20 ортов = 720 пфеннигов" }), "1 орт = 36 пфеннигов"),
    grid,
  );
}

function renderMisc(ctx: SheetContext): HTMLElement {
  const list = el("div", { cls: "cs-misc-list" });
  const misc = ctx.character.misc;

  const rebuild = () => {
    list.empty();
    misc.forEach((value, index) => {
      list.append(
        el(
          "div",
          { cls: "cs-misc-row" },
          textInput(value, (v) => {
            misc[index] = v;
            ctx.save();
          }, { onCommit: () => ctx.commit(), placeholder: "Особая вещь" }),
          iconButton("✕", "Удалить строку", () => {
            misc.splice(index, 1);
            rebuild();
            ctx.commit();
          }),
        ),
      );
    });
    if (misc.length === 0) list.append(emptyRow("Пусто"));
  };
  rebuild();

  return section(
    "Иное",
    "cs-section-misc",
    list,
    el("div", { cls: "cs-section-actions" }, button("+ строка", () => {
      misc.push("");
      rebuild();
      ctx.commit();
    })),
  );
}

function renderPlaces(ctx: SheetContext): HTMLElement {
  const c = ctx.character;
  const list = el("div", { cls: "cs-places" });
  for (const place of ctx.config.places.places) {
    list.append(hint(el("div", { cls: "cs-place-row", text: `${place.code} — ${place.name}` }), place.name));
  }
  for (const place of c.places) {
    list.append(
      el(
        "div",
        { cls: "cs-place-row cs-place-row--custom" },
        el("span", { text: place }),
        iconButton("✕", "Удалить обозначение", () => {
          c.places = c.places.filter((p) => p !== place);
          ctx.commit();
        }),
      ),
    );
  }

  const input = textInput("", () => {}, { placeholder: "Свой код, например Т" });
  const add = button("+ обозначение", () => {
    const value = input.value.trim();
    if (!value || c.places.includes(value)) return;
    c.places.push(value);
    ctx.commit();
  });

  return section(
    "Памятка по местам хранения",
    "cs-section-places",
    hint(el("div", { cls: "cs-muted", text: ctx.config.places.hint ?? "" }), "В один карман — только один предмет"),
    list,
    el("div", { cls: "cs-inline" }, input, add),
  );
}

function placeOptions(ctx: SheetContext): { value: string; label: string }[] {
  const options = ctx.config.places.places.map((place) => ({ value: place.code, label: place.code }));
  for (const place of ctx.character.places) {
    if (!options.some((o) => o.value === place)) options.push({ value: place, label: place });
  }
  return options;
}

function renderEquipment(ctx: SheetContext): HTMLElement {
  const body = el("div", { cls: "cs-equipment" });
  const items = ctx.character.equipment;

  if (items.length === 0) body.append(emptyRow("Пока ничего нет"));

  for (const item of items) {
    body.append(renderEquipmentRow(ctx, item));
  }

  const actions = el(
    "div",
    { cls: "cs-section-actions" },
    button("+ предмет", () => {
      items.push(defaultEquipmentItem("", "item"));
      ctx.commit();
    }),
    button("+ оружие", () => {
      const item = defaultEquipmentItem("Новое оружие", "weapon", ctx.config);
      items.push(item);
      ctx.commit();
      ctx.openWeapon(item);
    }),
    button("+ броня", () => {
      const item = defaultEquipmentItem("Новая броня", "armor", ctx.config);
      items.push(item);
      ctx.commit();
      ctx.openArmor(item);
    }),
  );

  return section("Снаряжение", "cs-section-equipment", body, actions);
}

function renderEquipmentRow(ctx: SheetContext, item: EquipmentItem): HTMLElement {
  const kindMark = item.kind === "weapon" ? "⚔" : item.kind === "armor" ? "🛡" : "•";

  const nameInput = textInput(item.name, (v) => {
    item.name = v;
    ctx.save();
  }, { onCommit: () => ctx.commit(), placeholder: "Название предмета" });

  const placeSelect = selectField(item.place, placeOptions(ctx), (value) => {
    item.place = value;
    ctx.commit();
  }, { cls: "cs-place-select" });

  const detailsButton = hint(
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

  const paramsButton =
    item.kind === "weapon"
      ? iconButton("⚙", "Параметры оружия", () => ctx.openWeapon(item))
      : item.kind === "armor"
        ? iconButton("⚙", "Параметры брони", () => ctx.openArmor(item))
        : el("span", { cls: "cs-icon-spacer" });

  const row = el(
    "div",
    { cls: "cs-equipment-row" },
    el("span", { cls: "cs-kind", text: kindMark }),
    nameInput,
    placeSelect,
    detailsButton,
    paramsButton,
    iconButton("✕", "Удалить предмет", () => {
      ctx.character.equipment = ctx.character.equipment.filter((entry) => entry.id !== item.id);
      ctx.commit();
    }),
  );
  return row;
}
