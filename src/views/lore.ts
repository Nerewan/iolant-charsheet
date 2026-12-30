import { el, hint, textArea, textInput, iconButton } from "../ui/dom.ts";
import { bar, barTool, page, panel, sheetHeader } from "../ui/sheet.ts";
import type { SheetContext } from "./common.ts";
import { makeId, skillDisplayName } from "../model/character.ts";
import { FeatureModal } from "../ui/modals.ts";
import type { Character, FeatureEntry } from "../model/types.ts";

/** Строк «жизненных событий» на бланке. */
const EVENT_ROWS = 10;
/** Строк «Дополнительно» в каждой колонке бланка. */
const FEATURE_ROWS = 11;

export function renderLore(ctx: SheetContext): HTMLElement {
  const c = ctx.character;

  return page(
    "cs-sheet-lore",
    sheetHeader(
      [
        { label: "Имя", value: c.name, onChange: (v) => (c.name = v), onCommit: () => ctx.commit(), wide: true },
      ],
      "page",
      { plain: true },
    ),
    renderOrigin(ctx),
    renderEvents(ctx),
    renderFeatures(ctx),
  );
}

/* ---------- Происхождение ---------- */

function renderOrigin(ctx: SheetContext): HTMLElement {
  const origin = ctx.character.story;
  return el(
    "div",
    { cls: "cs-block" },
    bar("Происхождение и семья"),
    el(
      "div",
      { cls: "cs-lined-text" },
      textArea(origin.origin, (v) => {
        origin.origin = v;
        ctx.save();
      }, { onCommit: () => ctx.commit(), placeholder: "Откуда родом, семья, воспитание", cls: "cs-origin" }),
    ),
  );
}

/* ---------- Жизненные события ---------- */

function renderEvents(ctx: SheetContext): HTMLElement {
  const story = ctx.character.story;

  const rebuild = (host: HTMLElement) => {
    host.empty();
    story.events.forEach((event, index) => {
      host.append(
        el(
          "div",
          { cls: "cs-event-row" },
          textInput(event.year, (v) => {
            event.year = v;
            ctx.save();
          }, { onCommit: () => ctx.commit(), placeholder: "Год", cls: "cs-event-year" }),
          textInput(event.text, (v) => {
            event.text = v;
            ctx.save();
          }, { onCommit: () => ctx.commit(), placeholder: "Событие", cls: "cs-event-text" }),
          iconButton("✕", "Удалить событие", () => {
            story.events.splice(index, 1);
            rebuild(host);
            ctx.commit();
          }),
        ),
      );
    });
    for (let i = story.events.length; i < EVENT_ROWS; i += 1) {
      host.append(el("div", { cls: "cs-event-row cs-event-row--empty" }, el("span"), el("span")));
    }
  };

  const list = el("div", { cls: "cs-events" });
  rebuild(list);

  return el(
    "div",
    { cls: "cs-block" },
    bar("Важные жизненные события", [barTool("+", "Добавить событие", () => {
      story.events.push({ year: "", text: "" });
      ctx.commit();
    })]),
    list,
  );
}

/* ---------- Особенности ---------- */

function renderFeatures(ctx: SheetContext): HTMLElement {
  const columns = Math.max(2, ctx.plugin.settings.featuresColumns);
  const grid = el("div", {
    cls: "cs-features",
    style: { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` },
  });

  const cells: HTMLElement[] = [];
  for (const feature of ctx.character.features) cells.push(renderFeatureCell(ctx, feature));
  while (cells.length < columns * FEATURE_ROWS) {
    const add = el("div", { cls: "cs-feature-cell cs-feature-cell--add" });
    add.addEventListener("click", () => addFeature(ctx, add));
    cells.push(add);
  }
  grid.append(...cells);

  return el(
    "div",
    { cls: "cs-block cs-block--features" },
    bar("Дополнительно (достоинства, недостатки, особенности)", [
      barTool("+", "Добавить особенность", () => addFeature(ctx, null)),
    ]),
    panel(grid),
  );
}

function renderFeatureCell(ctx: SheetContext, feature: FeatureEntry): HTMLElement {
  const name = el("div", { cls: "cs-feature-name", text: feature.name || "Без названия" });
  const cell = el("div", { cls: "cs-feature-cell" }, name, renderBonusList(feature.bonuses));
  if (feature.description) hint(cell, feature.description);
  cell.addEventListener("click", () => {
    new FeatureModal(ctx.app, ctx.config, skillOptions(ctx.character), feature, (updated) => {
      const index = ctx.character.features.findIndex((entry) => entry.id === feature.id);
      if (index >= 0) ctx.character.features[index] = updated;
      ctx.commit();
    }).open();
  });
  return cell;
}

function addFeature(ctx: SheetContext, anchor: HTMLElement | null): void {
  const feature: FeatureEntry = { id: makeId("feature"), name: "", description: "", bonuses: [] };
  new FeatureModal(ctx.app, ctx.config, skillOptions(ctx.character), feature, (updated) => {
    const existing = ctx.character.features.findIndex((entry) => entry.id === updated.id);
    if (existing >= 0) ctx.character.features[existing] = updated;
    else ctx.character.features.push(updated);
    ctx.commit();
  }).open();
  anchor?.blur();
}

function renderBonusList(bonuses: { label: string; value: number; kind: string }[]): HTMLElement {
  const list = el("div", { cls: "cs-feature-bonuses" });
  for (const bonus of bonuses) {
    const cls = bonus.value > 0 ? "cs-positive" : bonus.value < 0 ? "cs-negative" : "cs-muted";
    const text = `${bonus.label} ${bonus.value > 0 ? "+" : ""}${bonus.value}`;
    list.append(el("span", { cls, text }));
  }
  return list;
}

export function skillOptions(character: Character): { value: string; label: string }[] {
  return character.skills.map((skill) => ({ value: skill.id, label: skillDisplayName(skill) }));
}
