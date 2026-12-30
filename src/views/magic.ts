import { el, textArea, textInput, iconButton } from "../ui/dom.ts";
import { bar, barTool, page, sheetHeader } from "../ui/sheet.ts";
import type { SheetContext } from "./common.ts";
import { makeId } from "../model/character.ts";
import type { SpellEntry } from "../model/types.ts";

/** Строк таблицы арканов на бланке. */
const SPELL_ROWS = 8;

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

export function renderMagic(ctx: SheetContext): HTMLElement {
  const spells = ctx.character.spells;

  return page(
    "cs-sheet-magic",
    sheetHeader(
      [
        {
          label: "Имя",
          value: ctx.character.name,
          onChange: (v) => (ctx.character.name = v),
          onCommit: () => ctx.commit(),
          wide: true,
        },
      ],
      "page",
      { plain: true },
    ),
    el(
      "div",
      { cls: "cs-block cs-block--spells" },
      bar("Арканы / Ритуалы / Рецепты", [
        barTool("+", "Добавить заклинание", () => {
          spells.push(newSpell());
          ctx.commit();
        }),
      ]),
      renderTable(ctx),
    ),
  );
}

function renderTable(ctx: SheetContext): HTMLElement {
  const spells = ctx.character.spells;
  const table = el("div", { cls: "cs-table cs-spells" });

  table.append(
    el(
      "div",
      { cls: "cs-table-head" },
      el("span", { text: "№" }),
      ...COLUMNS.map((column) => el("span", { text: column.title })),
      el("span", { text: "" }),
    ),
  );

  for (let index = 0; index < SPELL_ROWS; index += 1) {
    const spell = spells[index];
    table.append(spell ? renderSpellRow(ctx, spell, index) : renderEmptyRow(index));
  }

  for (let index = SPELL_ROWS; index < spells.length; index += 1) {
    table.append(renderSpellRow(ctx, spells[index], index));
  }

  return table;
}

function renderEmptyRow(index: number): HTMLElement {
  return el(
    "div",
    { cls: "cs-table-row cs-spells-row cs-table-empty" },
    el("span", { cls: "cs-index", text: String(index + 1) }),
    ...COLUMNS.map(() => el("span")),
    el("span"),
  );
}

function renderSpellRow(ctx: SheetContext, spell: SpellEntry, index: number): HTMLElement {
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

  return el(
    "div",
    { cls: "cs-table-row cs-spells-row" },
    el("span", { cls: "cs-index", text: String(index + 1) }),
    ...cells,
    el(
      "span",
      { cls: "cs-row-tools" },
      iconButton("✕", "Удалить заклинание", () => {
        ctx.character.spells = ctx.character.spells.filter((entry) => entry.id !== spell.id);
        ctx.commit();
      }),
    ),
  );
}
