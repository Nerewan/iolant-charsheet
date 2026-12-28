import { el, textArea, textInput, button, iconButton } from "../ui/dom.ts";
import { section, labeled, emptyRow, type SheetContext } from "./common.ts";
import { makeId } from "../model/character.ts";
import type { SpellEntry } from "../model/types.ts";

const COLUMNS: { key: keyof SpellEntry; title: string; multiline?: boolean }[] = [
  { key: "name", title: "Название" },
  { key: "energy", title: "Эн." },
  { key: "ingredients", title: "Ингредиенты", multiline: true },
  { key: "effect", title: "Эффект", multiline: true },
  { key: "range", title: "Дальн." },
  { key: "duration", title: "Длит." },
  { key: "notes", title: "Дополнения", multiline: true },
];

function newSpell(): SpellEntry {
  return {
    id: makeId("spell"),
    name: "",
    energy: "",
    ingredients: "",
    effect: "",
    range: "",
    duration: "",
    notes: "",
  };
}

export function renderSheet4(ctx: SheetContext): HTMLElement {
  const spells = ctx.character.spells;
  const table = el("div", { cls: "cs-spells" });

  table.append(
    el(
      "div",
      { cls: "cs-spell-row cs-spell-row--head" },
      el("span", { text: "#" }),
      ...COLUMNS.map((column) => el("span", { text: column.title })),
      el("span", { text: "" }),
    ),
  );

  if (spells.length === 0) table.append(emptyRow("Список пуст"));

  spells.forEach((spell, index) => {
    const cells = COLUMNS.map((column) => {
      const value = spell[column.key];
      const text = typeof value === "string" ? value : "";
      const setter = (v: string) => {
        spell[column.key] = v;
        ctx.save();
      };
      if (column.multiline) {
        return textArea(text, setter, { onCommit: () => ctx.commit(), placeholder: column.title });
      }
      return textInput(text, setter, { onCommit: () => ctx.commit(), placeholder: column.title });
    });

    table.append(
      el(
        "div",
        { cls: "cs-spell-row" },
        el("span", { cls: "cs-muted", text: String(index + 1) }),
        ...cells,
        iconButton("✕", "Удалить заклинание", () => {
          ctx.character.spells = spells.filter((entry) => entry.id !== spell.id);
          ctx.commit();
        }),
      ),
    );
  });

  return el(
    "div",
    { cls: "cs-sheet cs-sheet-4" },
    section(
      "Персонаж",
      "cs-section-header",
      labeled("Имя", textInput(ctx.character.name, (v) => {
        ctx.character.name = v;
        ctx.save();
      }, { onCommit: () => ctx.commit() })),
    ),
    section(
      "Арканы / Ритуалы / Рецепты",
      "cs-section-spells",
      table,
      el("div", { cls: "cs-section-actions" }, button("+ заклинание", () => {
        ctx.character.spells.push(newSpell());
        ctx.commit();
      })),
    ),
  );
}
