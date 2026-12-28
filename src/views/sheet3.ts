import { el, textArea, textInput, button, iconButton } from "../ui/dom.ts";
import { section, labeled, emptyRow, type SheetContext } from "./common.ts";
import { makeId } from "../model/character.ts";
import { FeatureModal } from "../ui/modals.ts";
import type { Character } from "../model/types.ts";

export function renderSheet3(ctx: SheetContext): HTMLElement {
  return el(
    "div",
    { cls: "cs-sheet cs-sheet-3" },
    section(
      "Персонаж",
      "cs-section-header",
      labeled("Имя", textInput(ctx.character.name, (v) => {
        ctx.character.name = v;
        ctx.save();
      }, { onCommit: () => ctx.commit() })),
    ),
    renderOrigin(ctx),
    renderEvents(ctx),
    renderFeatures(ctx),
  );
}

function renderOrigin(ctx: SheetContext): HTMLElement {
  const origin = ctx.character.story;
  return section(
    "Происхождение и семья",
    "cs-section-origin",
    textArea(origin.origin, (v) => {
      origin.origin = v;
      ctx.save();
    }, { onCommit: () => ctx.commit(), placeholder: "Откуда родом, семья, воспитание", cls: "cs-origin" }),
  );
}

function renderEvents(ctx: SheetContext): HTMLElement {
  const story = ctx.character.story;
  const list = el("div", { cls: "cs-events" });

  const rebuild = () => {
    list.empty();
    story.events.forEach((event, index) => {
      list.append(
        el(
          "div",
          { cls: "cs-event-row" },
          textInput(event.year, (v) => {
            event.year = v;
            ctx.save();
          }, { onCommit: () => ctx.commit(), placeholder: "Год", cls: "cs-event-year" }),
          textArea(event.text, (v) => {
            event.text = v;
            ctx.save();
          }, { onCommit: () => ctx.commit(), placeholder: "Событие" }),
          iconButton("✕", "Удалить событие", () => {
            story.events.splice(index, 1);
            rebuild();
            ctx.commit();
          }),
        ),
      );
    });
    if (story.events.length === 0) list.append(emptyRow("Событий пока нет"));
  };
  rebuild();

  return section(
    "Важные жизненные события",
    "cs-section-events",
    list,
    el("div", { cls: "cs-section-actions" }, button("+ событие", () => {
      story.events.push({ year: "", text: "" });
      rebuild();
      ctx.commit();
    })),
  );
}

function renderFeatures(ctx: SheetContext): HTMLElement {
  const columns = ctx.plugin.settings.featuresColumns;
  const grid = el("div", {
    cls: "cs-features",
    style: { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` },
  });

  ctx.character.features.forEach((feature, index) => {
    const cell = el(
      "div",
      { cls: "cs-feature-cell" },
      el("div", { cls: "cs-feature-name", text: feature.name || "Без названия" }),
      el("div", { cls: "cs-feature-desc", text: feature.description }),
      renderBonusList(feature.bonuses),
    );
    cell.addEventListener("click", () => ctx.openFeature(feature, index));
    grid.append(cell);
  });

  const addCell = el("div", { cls: "cs-feature-cell cs-feature-cell--add", text: "+ особенность" });
  addCell.addEventListener("click", () => {
    const index = ctx.character.features.length;
    ctx.character.features.push({ id: makeId("feature"), name: "", description: "", bonuses: [] });
    const feature = ctx.character.features[index];
    new FeatureModal(ctx.app, ctx.config, skillOptions(ctx.character), feature, (updated) => {
      ctx.character.features[index] = updated;
      ctx.commit();
    }).open();
  });
  grid.append(addCell);

  return section("Дополнительно (достоинства, недостатки, особенности)", "cs-section-features", grid);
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
  return character.skills.map((skill) => ({ value: skill.id, label: skill.name }));
}
