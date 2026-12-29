import { checkbox, el, hint, numberInput, textInput, iconButton } from "../ui/dom.ts";
import {
  bar,
  barTool,
  createPopover,
  miniButton,
  numberSquare,
  page,
  panel,
  panelTight,
  placePopover,
  popRow,
  sheetHeader,
  valueSquare,
} from "../ui/sheet.ts";
import type { SheetContext } from "./common.ts";
import { computeDerived, type DerivedValue } from "../calc/derived.ts";
import { armorHint, computeArmor } from "../calc/armor.ts";
import { computeMtt } from "../calc/mtt.ts";
import { computeWounds, woundCellCount, woundClickCrossed, woundDragCrossed, woundStageIndex } from "../calc/wounds.ts";
import {
  computeSkillCheck,
  computeWeaponCheck,
  skillHint,
  skillValidation,
  weaponHint,
} from "../calc/skills.ts";
import { stressHint } from "../calc/stress.ts";
import { statBonusSources } from "../calc/stats.ts";
import { defaultEquipmentItem } from "../model/character.ts";
import type { CharacterSkill, EquipmentItem } from "../model/types.ts";

/** Колонки навыков: порядок групп повторяет бланк. */
/** Группы навыков разложены по четырём колонкам бланка так, чтобы столбцы были ровными. */
const SKILL_COLUMNS: string[][] = [
  ["group.reflexes", "group.will"],
  ["group.intellect", "group.appearance"],
  ["group.mystic", "group.special"],
  ["group.craft", "group.charisma", "group.expert", "group.constitution"],
];

/** Сколько строк таблицы оружия показывать всегда (как на бланке). */
const WEAPON_ROWS = 5;

export function renderSheet1(ctx: SheetContext): HTMLElement {
  const c = ctx.character;

  return page(
    "cs-sheet-1",
    sheetHeader(
      [
        { label: "Имя", value: c.name, onChange: (v) => (c.name = v), onCommit: () => ctx.commit(), wide: true },
        { label: "Прозвище", value: c.header.nickname, onChange: (v) => (c.header.nickname = v), onCommit: () => ctx.commit(), wide: true },
        { label: "Путь", value: c.header.path, onChange: (v) => (c.header.path = v), onCommit: () => ctx.commit() },
        { label: "Религия", value: c.header.religion, onChange: (v) => (c.header.religion = v), onCommit: () => ctx.commit() },
        { label: "Возраст", value: c.header.age, onChange: (v) => (c.header.age = v), onCommit: () => ctx.commit() },
        { label: "Раса", value: c.header.race, onChange: (v) => (c.header.race = v), onCommit: () => ctx.commit() },
      ],
      false,
      { plain: true },
    ),
    el(
      "div",
      { cls: "cs-s1-main" },
      renderFateRail(ctx),
      el("div", { cls: "cs-s1-left" }, renderStats(ctx), renderResources(ctx)),
      el(
        "div",
        { cls: "cs-s1-right" },
        renderZones(ctx),
        renderCombat(ctx),
        renderWounds(ctx),
        renderWeapons(ctx),
      ),
    ),
    renderSkills(ctx),
    renderLegend(ctx),
  );
}

/* ---------- Характеристики ---------- */

function renderStats(ctx: SheetContext): HTMLElement {
  const list = el("div", { cls: "cs-stats" });
  const wrapper = el("div", { cls: "cs-block" }, bar("Характеристики"), panelTight(list));

  // «Удача»: по нажатию на квадрат открываются счётчики «было / осталось».
  const luckPop = createPopover(wrapper, (root) => {
    const r = ctx.character.resources;
    const maxValue = el("span", { cls: "cs-num-cell", text: "" });
    const leftValue = el("span", { cls: "cs-num-cell", text: "" });
    const refresh = () => {
      maxValue.setText(String(r.luck.max));
      leftValue.setText(String(r.luck.left));
    };
    root.append(
      popRow("Удача, было", miniButton("−", () => {
        r.luck.max = Math.max(0, r.luck.max - 1);
        refresh();
        ctx.save();
      }), maxValue, miniButton("+", () => {
        r.luck.max += 1;
        refresh();
        ctx.save();
      })),
      popRow("Осталось", miniButton("−", () => {
        r.luck.left = Math.max(0, r.luck.left - 1);
        refresh();
        ctx.save();
      }), leftValue, miniButton("+", () => {
        r.luck.left += 1;
        refresh();
        ctx.save();
      })),
      el("div", { cls: "cs-muted", text: "Переброс — 2, узнать бросок мастера — 1, +N к броску — N." }),
    );
    refresh();
  });

  for (const stat of ctx.config.stats.stats) {
    const total = ctx.stats[stat.id];
    if (!total) continue;
    const sources = statBonusSources(ctx.character, stat.id);

    const base = numberInput(total.base, (v) => {
      ctx.character.stats[stat.id] = v;
      ctx.save();
    }, { onCommit: () => ctx.commit(), cls: "cs-stat-base" });

    const box = el(
      "div",
      { cls: ["cs-stat-box", stat.id === "stat.luck" ? "cs-stat-box--button" : ""].filter(Boolean).join(" ") },
      base,
      el(
        "span",
        { cls: ["cs-stat-total", total.total === 0 ? "cs-dead" : ""].filter(Boolean).join(" "), text: String(total.total) },
      ),
    );

    if (stat.id === "stat.luck") {
      box.addEventListener("click", () => {
        placePopover(luckPop, box, wrapper);
        luckPop.toggle();
      });
    }

    hint(
      box,
      [
        stat.id === "stat.luck" ? "Нажмите, чтобы открыть «было / осталось»" : "",
        `Прокачиваемая часть: ${total.base}`,
        ...sources.map((s) => `${s.label}: ${s.value > 0 ? "+" : ""}${s.value}`),
        `Итог: ${total.total}`,
        total.total === 0 ? "0 — персонаж погиб" : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );

    list.append(
      el(
        "div",
        { cls: "cs-stat-row" },
        hint(el("span", { cls: "cs-stat-name", text: stat.name }), [stat.hint, `Итог: ${total.total}`].join("\n")),
        box,
      ),
    );
  }

  return wrapper;
}

/* ---------- Ресурсы и производные ---------- */

function renderResources(ctx: SheetContext): HTMLElement {
  const r = ctx.character.resources;
  const derived = computeDerived(ctx.config, ctx.stats);
  const byId = (id: string) => derived.find((entry) => entry.def.id === id);

  const energyDef = byId("derived.energy");

  // Сетка 4×3, как в бланке: три ряда по четыре квадрата. Плашки-заголовка нет.
  const grid = el("div", { cls: "cs-squares cs-squares--4" });
  const wrapper = el("div", { cls: "cs-block" }, panelTight(grid));

  const stressSquare = numberSquare("Стресс", r.stress, (v) => {
    r.stress = v;
    ctx.save();
  }, { onCommit: () => ctx.commit(), note: "подсказка" });

  grid.append(
    renderFate(ctx),
    numberSquare("Душа", r.soul, (v) => {
      r.soul = v;
      ctx.save();
    }, { onCommit: () => ctx.commit(), max: 100 }),
    numberSquare("Порча", r.corruption, (v) => {
      r.corruption = v;
      ctx.save();
    }, { onCommit: () => ctx.commit() }),
    energySquare(ctx, wrapper, energyDef?.value ?? 0),
    ...["derived.ap", "derived.run", "derived.jump", "derived.carry"].map((id) => derivedSquare(byId(id))),
    derivedSquare(byId("derived.lift")),
    stressSquare,
    numberSquare("Бессон.", r.insomnia, (v) => {
      r.insomnia = v;
      ctx.save();
    }, { onCommit: () => ctx.commit() }),
    numberSquare("Истощ.", r.exhaustion, (v) => {
      r.exhaustion = v;
      ctx.save();
    }, { onCommit: () => ctx.commit() }),
  );

  const stressBox = stressSquare.querySelector(".cs-square-box");
  if (stressBox) hint(stressBox as HTMLElement, stressHint(r.stress, ctx.stats["stat.will"]?.total ?? 0));

  return wrapper;
}

/**
 * Энергия (у жреца — ОБМ): значение в квадрате, нажатие открывает панель
 * с полем значения и переключателем «Жрец».
 */
function energySquare(ctx: SheetContext, container: HTMLElement, fallback: number): HTMLElement {
  const r = ctx.character.resources;
  const label = () => (r.priest ? "ОБМ" : "Энергия");
  const current = () => (r.priest ? r.obm : r.energy || fallback);

  const box = el("div", { cls: "cs-square-box cs-square-box--button", text: String(current()) });
  const node = el(
    "div",
    { cls: "cs-square" },
    box,
    el("span", { cls: "cs-square-label", text: label() }),
    el("span", { cls: "cs-square-note", text: r.priest ? "вместо Энергии" : "" }),
  );

  const pop = createPopover(container, (root) => {
    const input = numberInput(current(), (v) => {
      if (r.priest) r.obm = v;
      else r.energy = v;
      box.setText(String(v));
      ctx.save();
    }, { onCommit: () => ctx.commit(), min: 0 });
    root.append(
      popRow(label(), input),
      popRow(
        "Жрец",
        checkbox(r.priest, (v) => {
          r.priest = v;
          ctx.commit();
        }),
        el("span", { cls: "cs-pop-text", text: "ОБМ вместо Энергии" }),
      ),
    );
  });

  box.addEventListener("click", () => {
    placePopover(pop, box, container);
    pop.toggle();
  });
  hint(box, "Энергия (у жреца — ОБМ).\nНажатие — значение и переключатель «Жрец».");

  return node;
}

function derivedSquare(entry: DerivedValue | undefined): HTMLElement {
  if (!entry) return el("span", { cls: "cs-square" });
  const node = valueSquare(entry.def.name, String(entry.value), undefined, entry.def.label);
  return hint(node, `${entry.def.name} (${entry.def.label})\n${entry.def.hint}\nЗначение: ${entry.value}`);
}

/* ---------- Кубы судьбы ---------- */

/**
 * Кубы судьбы живут в левом поле листа (`.cs-fate-rail`): колонка привязана
 * к верху основной сетки (`.cs-s1-main`), на 26 px ниже плашки «Характеристики».
 */
function renderFateRail(ctx: SheetContext): HTMLElement | null {
  const r = ctx.character.resources;
  const icons: HTMLElement[] = [];
  for (const die of ctx.config.fateDice.dice) {
    const total = r.fateDice[die.id] ?? 0;
    const spent = r.fateDiceSpent[die.id] ?? 0;
    const remaining = Math.max(0, total - spent);
    for (let i = 0; i < remaining; i += 1) {
      const color = ctx.plugin.settings.dieColors[die.id] ?? die.color;
      // Без подписи: тип куба различается цветом, название — в подсказке.
      const icon = el("div", { cls: "cs-die", style: { background: color } });
      hint(icon, `${die.name}: ${die.hint}\nДвойной клик или долгое нажатие — потратить`);
      const spend = () => {
        r.fateDiceSpent[die.id] = Math.min(total, (r.fateDiceSpent[die.id] ?? 0) + 1);
        ctx.commit();
      };
      icon.addEventListener("dblclick", spend);
      bindLongPress(icon, spend);
      icons.push(icon);
    }
  }
  if (icons.length === 0) return null;
  return el("div", { cls: "cs-fate-rail", attr: { "aria-label": "Кубы судьбы" } }, ...icons);
}

function renderFate(ctx: SheetContext): HTMLElement {
  const r = ctx.character.resources;
  const box = el("div", { cls: "cs-square-box cs-square-box--button", text: String(r.fate) });
  box.addEventListener("click", () => ctx.openFate());
  hint(box, "Судьба: очки и кубы.\nНажатие — настройки Судьбы.");

  return el("div", { cls: "cs-square" }, box, el("span", { cls: "cs-square-label", text: "Судьба" }));
}

function bindLongPress(target: HTMLElement, action: () => void, ms = 550): void {
  let timer: number | null = null;
  const stop = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
  };
  target.addEventListener("pointerdown", () => {
    stop();
    timer = window.setTimeout(() => {
      stop();
      action();
    }, ms);
  });
  for (const event of ["pointerup", "pointerleave", "pointercancel"]) target.addEventListener(event, stop);
}

/* ---------- Зоны поражения и ОБ ---------- */

function renderZones(ctx: SheetContext): HTMLElement {
  const armor = computeArmor(ctx.character, ctx.config);
  const roll = ctx.character.zoneRoll;
  const list = el("div", { cls: "cs-zones" });
  const wrapper = el(
    "div",
    { cls: "cs-block" },
    el(
      "div",
      { cls: "cs-zones-row" },
      // Плашка бланка: две строки, разделённые горизонтальной линией.
      el(
        "div",
        { cls: "cs-bar cs-bar--zones" },
        el("span", { cls: "cs-bar-title", text: "Зона поражения" }),
        el("span", { cls: "cs-zones-divider", attr: { "aria-hidden": "true" } }),
        el("span", { cls: "cs-bar-title", text: "Очки брони" }),
      ),
      list,
    ),
  );

  const pop = createPopover(wrapper, (root) => {
    root.append(
      popRow(
        "Бросок 1d100",
        numberInput(roll ?? 0, (v) => {
          ctx.character.zoneRoll = v > 0 ? Math.min(100, Math.max(1, Math.round(v))) : null;
          ctx.save();
        }, { onCommit: () => ctx.commit(), min: 1, max: 100, cls: "cs-pop-input" }),
        miniButton("сброс", () => {
          ctx.character.zoneRoll = null;
          ctx.commit();
        }, "Снять подсветку"),
      ),
    );
  });

  const hovered = el("div", { cls: "cs-pop-title", text: "" });
  const detail = el("div", { cls: "cs-pop-text", text: "" });
  pop.root.prepend(hovered, detail);

  for (const zone of ctx.config.hitZones.zones) {
    const zoneArmor = armor[zone.id];
    const hit = roll !== null && roll >= zone.from && roll <= zone.to;
    const cell = el(
      "div",
      { cls: ["cs-zone", hit ? "cs-zone--hit" : ""].filter(Boolean).join(" ") },
      // Значения кубов (диапазон броска 1d100) — в ячейке названия зоны.
      el(
        "div",
        { cls: "cs-zone-top" },
        el("span", { cls: "cs-zone-name", text: zone.name }),
        el("span", { cls: "cs-zone-range", text: `${zone.from}–${zone.to}` }),
      ),
      el("div", { cls: "cs-zone-ob", text: String(zoneArmor.total) }),
    );
    hint(cell, armorHint(zoneArmor));
    cell.addEventListener("click", () => {
      hovered.setText(zone.name);
      detail.setText(
        [
          `Урон: ×${zone.coef > 1 ? zone.coef : 1}`,
          armorHint(zoneArmor),
        ].join("\n"),
      );
      placePopover(pop, cell, wrapper);
      pop.toggle();
    });
    list.append(cell);
  }

  return wrapper;
}

/* ---------- МТТ и итоги ---------- */

function renderCombat(ctx: SheetContext): HTMLElement {
  const c = ctx.character;
  const mtt = computeMtt(c, ctx.config, ctx.stats);
  const box = el("div", { cls: "cs-mtt-box", text: formatSigned(mtt.total) });
  hint(
    box,
    [
      "МТТ — плоское значение, вычитаемое из входящего урона",
      `Телосложение (таблица): ${mtt.cons}`,
      `Уровень (таблица): ${mtt.level}`,
      `Особенности: ${mtt.feature}`,
      `Предметы: ${mtt.item}`,
      `От мастера: ${mtt.gm}`,
      mtt.override !== null ? `Ручное переопределение: ${mtt.override}` : "",
      `Итог: ${formatSigned(mtt.total)}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );

  const wrapper = el(
    "div",
    { cls: "cs-combat" },
    el("span", { cls: "cs-mtt-label", text: "МТТ" }),
    box,
  );

  // Ручные поля — только в подсказке-панели, как и бросок 1d100 у зон.
  const pop = createPopover(wrapper, (root) => {
    const field = (label: string, value: number, set: (v: number) => void) =>
      popRow(label, numberInput(value, (v) => {
        set(v);
        ctx.save();
      }, { onCommit: () => ctx.commit(), cls: "cs-pop-input" }));
    root.append(
      el("div", { cls: "cs-pop-title", text: "МТТ: поправки" }),
      field("Особенности", c.mtt.feature, (v) => (c.mtt.feature = v)),
      field("Предметы", c.mtt.item, (v) => (c.mtt.item = v)),
      field("Мастер", c.mtt.gm, (v) => (c.mtt.gm = v)),
      field("Ручное", c.mtt.override ?? 0, (v) => (c.mtt.override = v === 0 ? null : v)),
    );
  });
  box.classList.add("cs-mtt-box--button");
  box.addEventListener("click", () => {
    placePopover(pop, box, wrapper);
    pop.toggle();
  });

  return wrapper;
}

function formatSigned(value: number): string {
  return value > 0 ? `-${value}` : String(value);
}

/* ---------- Ранения ---------- */

function renderWounds(ctx: SheetContext): HTMLElement {
  const config = ctx.config;
  const total = woundCellCount(config);
  const grid = el("div", { cls: "cs-wounds" });
  const cells: HTMLDivElement[] = [];
  const stageRows: HTMLElement[] = [];

  // Зачёркивание — только ведущий отрезок: состояние сводится к числу ячеек.
  let crossed = computeWounds(ctx.character, config).crossed;
  let origin = -1;

  const statusText = el("span", { cls: "cs-wound-status" });
  const status = hint(
    el("div", { cls: "cs-wound-state" }, statusText),
    [
      "Ранения заполняются строго по порядку",
      "Клик или свайп вправо — зачеркнуть, влево — очистить",
      "Полная полоска не штрафует: ОГЛШ следующей стадии — с её первой ячейки",
    ].join("\n"),
  );

  // Перерисовка сетки под текущее значение `crossed` — без пересборки листа.
  const paint = (): void => {
    for (let index = 0; index < cells.length; index += 1) {
      cells[index]?.toggleClass("cs-wound-cell--crossed", index < crossed);
    }
    const state = woundStageIndex(crossed, config);
    const stage = config.wounds.stages[state];
    stageRows.forEach((row, index) => row.toggleClass("cs-wound-stage--current", index === state));
    statusText.setText(`${stage.name} · ОГЛШ ${stage.oglsh}`);
  };

  config.wounds.stages.forEach((stage, stageIndex) => {
    const row = el(
      "div",
      { cls: "cs-wound-stage" },
      el(
        "div",
        { cls: "cs-wound-head" },
        el("span", { cls: "cs-wound-name", text: stage.name }),
        hint(el("span", { cls: "cs-wound-bar", text: String(stage.oglsh) }), `ОГЛШ ${stage.oglsh}: штраф ко всем проверкам`),
      ),
      el("div", { cls: "cs-wound-cells" }),
    );
    const cellHolder = row.querySelector(".cs-wound-cells") as HTMLElement;
    stageRows[stageIndex] = row;

    for (let i = 0; i < config.wounds.cellsPerStage; i += 1) {
      const index = stageIndex * config.wounds.cellsPerStage + i;
      const cell = el("div", {
        cls: "cs-wound-cell",
        attr: { "data-index": index },
      });
      cells[index] = cell;
      cell.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        origin = index;
        crossed = woundClickCrossed(crossed, index, total);
        paint();
        grid.setPointerCapture?.(ev.pointerId);
      });
      cellHolder.append(cell);
    }
    grid.append(row);
  });

  // Протяжка: палец/курсор может выйти за пределы ячейки — индекс берём из точки.
  grid.addEventListener("pointermove", (ev) => {
    if (origin === -1) return;
    const target = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
    const index = target?.dataset?.index ? Number(target.dataset.index) : null;
    if (index === null || Number.isNaN(index)) return;
    const next = woundDragCrossed(origin, index, total);
    if (next === crossed) return;
    crossed = next;
    paint();
  });

  const finish = (): void => {
    if (origin === -1) return;
    origin = -1;
    ctx.character.wounds = Array.from({ length: total }, (_, index) => index < crossed);
    ctx.commit();
  };
  for (const event of ["pointerup", "pointercancel"]) grid.addEventListener(event, finish);
  grid.addEventListener("pointerleave", (ev) => {
    if (ev.buttons === 0) finish();
  });

  paint();

  return el("div", { cls: "cs-block" }, panel(status, grid));
}

/* ---------- Оружие ---------- */

function renderWeapons(ctx: SheetContext): HTMLElement {
  const body = el("div", { cls: "cs-table cs-weapons" });
  const weapons = ctx.character.equipment.filter((item) => item.kind === "weapon" && item.place === "V");

  const head = el(
    "div",
    { cls: "cs-table-head" },
    hint(el("span", { text: "" }), "Предварительный бонус к проверке броска"),
    ...["Название", "Тип", "Точ.", "Зам.", "Урон", "Ск.", "Над.", "Дальн.", "Особое"].map((t) =>
      el("span", { text: t }),
    ),
  );
  body.append(head);

  const damageNames = new Map(ctx.config.damageTypes.types.map((type) => [type.id, type.name]));

  for (const item of weapons.slice(0, WEAPON_ROWS)) {
    if (!item.weapon) continue;
    body.append(renderWeaponRow(ctx, item, damageNames));
  }
  for (let i = weapons.length; i < WEAPON_ROWS; i += 1) {
    body.append(el("div", { cls: "cs-table-row cs-table-empty" }, ...Array.from({ length: 10 }, () => el("span"))));
  }

  return el(
    "div",
    { cls: "cs-block" },
    bar("Оружие", [
      barTool("+", "Добавить оружие", () => {
        const item = defaultEquipmentItem("Новое оружие", "weapon", ctx.config);
        item.place = "V";
        ctx.character.equipment.push(item);
        ctx.commit();
        ctx.openWeapon(item);
      }),
    ]),
    body,
  );
}

function renderWeaponRow(
  ctx: SheetContext,
  item: EquipmentItem,
  damageNames: Map<string, string>,
): HTMLElement {
  if (!item.weapon) return el("div");
  const check = computeWeaponCheck(ctx.character, item, {
    config: ctx.config,
    stats: ctx.stats,
    stress: ctx.character.resources.stress,
    oglsh: ctx.oglsh,
  });
  const bonusCell = hint(el("div", { cls: "cs-weapon-bonus", text: String(check.total) }), weaponHint(check));
  const nameCell = el("span", { cls: "cs-link", text: item.name || "Без названия" });
  nameCell.addEventListener("click", () => ctx.openWeapon(item));

  const damageCell = hint(
    el(
      "div",
      { cls: "cs-weapon-damage" },
      ...item.weapon.damages.map((entry) => el("span", { cls: "cs-damage-entry", text: `${entry.dice} ${entry.typeId}` })),
    ),
    item.weapon.damages.map((entry) => `${damageNames.get(entry.typeId) ?? entry.typeId}: ${entry.dice}`).join("\n") || "—",
  );

  const bonusDefs = item.weapon.bonusIds
    .map((id) => ctx.config.weaponBonuses.bonuses.find((b) => b.id === id))
    .filter((def): def is NonNullable<typeof def> => Boolean(def));
  const specialNodes: HTMLElement[] = bonusDefs.map((def) =>
    el("span", {
      cls: def.checkBonus > 0 ? "cs-positive" : def.checkBonus < 0 ? "cs-negative" : "cs-muted",
      text: def.name,
    }),
  );
  if (item.weapon.special) specialNodes.push(el("span", { cls: "cs-muted", text: item.weapon.special }));
  const specialCell = hint(
    el("div", { cls: "cs-weapon-special" }, ...specialNodes),
    [...bonusDefs.map((def) => `${def.name}: ${def.hint}`), item.weapon.special].filter(Boolean).join("\n") || "—",
  );

  return el(
    "div",
    { cls: "cs-table-row" },
    bonusCell,
    nameCell,
    el("span", { cls: "cs-center", text: item.weapon.typeId }),
    el("span", { cls: "cs-num-cell", text: formatPlus(item.weapon.accuracy) }),
    el("span", { cls: "cs-center", text: item.weapon.notice }),
    damageCell,
    el("span", { cls: "cs-num-cell", text: String(item.weapon.speed) }),
    el("span", { cls: "cs-center", text: item.weapon.reliability }),
    el("span", { cls: "cs-center", text: item.weapon.range }),
    specialCell,
  );
}

function formatPlus(value: number): string {
  if (value === 0) return "0";
  return value > 0 ? `+${value}` : String(value);
}

/* ---------- Навыки ---------- */

function renderSkills(ctx: SheetContext): HTMLElement {
  const wrapper = el("div", { cls: "cs-skills" });
  const groups = new Map(ctx.config.skills.groups.map((group) => [group.id, group]));

  for (const columnIds of SKILL_COLUMNS) {
    const column = el("div", { cls: "cs-skill-column" });
    for (const groupId of columnIds) {
      const group = groups.get(groupId);
      if (!group) continue;
      const skills = ctx.character.skills.filter((skill) => skill.groupId === groupId);
      if (skills.length === 0) continue;

      const block = el("div", { cls: "cs-skill-group" });
      block.append(el("div", { cls: "cs-skill-group-title", text: group.name }));
      for (const skill of skills) block.append(renderSkillRow(ctx, skill));
      column.append(block);
    }
    wrapper.append(column);
  }

  return el(
    "div",
    { cls: "cs-block cs-block--skills" },
    bar("Навыки", [
      barTool(
        "?",
        "Предварительная сумма — {Характеристика} + {Навык} без куба 1d10. Штраф −3 при значении навыка ниже 1.",
        () => undefined,
      ),
    ]),
    wrapper,
  );
}

function renderSkillRow(ctx: SheetContext, skill: CharacterSkill): HTMLElement {
  const check = computeSkillCheck(ctx.character, skill, {
    config: ctx.config,
    stats: ctx.stats,
    stress: ctx.character.resources.stress,
    oglsh: ctx.oglsh,
  });
  const invalid = skillValidation(ctx.character, skill);
  const editableName = Boolean(skill.slot || skill.custom);

  const nameNode = editableName
    ? textInput(skill.name, (v) => {
        skill.name = v;
        ctx.save();
      }, { onCommit: () => ctx.commit(), cls: "cs-skill-custom-name" })
    : el("span", { cls: "cs-skill-name", text: skill.name });

  const row = el(
    "div",
    { cls: ["cs-skill-row", invalid ? "cs-invalid" : ""].filter(Boolean).join(" ") },
    renderDifficultyDots(skill.difficulty),
    nameNode,
    numberInput(skill.value, (v) => {
      skill.value = v;
      ctx.save();
    }, { onCommit: () => ctx.commit(), cls: "cs-skill-value" }),
    hint(el("span", { cls: "cs-skill-pre", text: String(check.preSum) }), skillHint(check)),
    el(
      "span",
      { cls: "cs-skill-extras" },
      renderAddSlotButton(ctx, skill),
      skill.custom
        ? iconButton("✕", "Удалить навык", () => {
            ctx.character.skills = ctx.character.skills.filter((s) => s.id !== skill.id);
            ctx.commit();
          })
        : null,
    ),
  );
  if (invalid) hint(row, invalid);
  return row;
}

function renderDifficultyDots(difficulty: number): HTMLElement {
  const dots = el("span", { cls: "cs-difficulty" });
  const count = Math.max(0, Math.round(difficulty) - 1);
  const columns = Math.ceil(count / 3);
  for (let col = 0; col < columns; col += 1) {
    const column = el("span", { cls: "cs-dot-col" });
    for (let row = 0; row < 3; row += 1) {
      if (col * 3 + row < count) column.append(el("span", { cls: "cs-dot" }));
    }
    dots.append(column);
  }
  if (count > 0) {
    hint(dots, `Коэффициент сложности прокачки: ×${difficulty}\nТочек: ${count} (по 3 в столбце — как на кубике d6)`);
  }
  return dots;
}

/** Кнопка «+» для навыков-слотов (Фехтование, Знание языка, Школа, Аспект, Эксперт и т.п.). */
function renderAddSlotButton(ctx: SheetContext, skill: CharacterSkill): HTMLElement {
  if (!skill.slot) return el("span");
  const match = /^(skill\.[a-zA-Z]+)\.(\d+)$/.exec(skill.id);
  if (!match) return el("span");
  const base = match[1];
  return iconButton("+", "Добавить ещё один такой навык", () => {
    const siblings = ctx.character.skills.filter(
      (s) => /^skill\.[a-zA-Z]+\.\d+$/.test(s.id) && s.id.startsWith(`${base}.`),
    );
    let nextIndex = 1;
    for (const sibling of siblings) {
      const num = Number(sibling.id.slice(base.length + 1));
      if (Number.isFinite(num) && num >= nextIndex) nextIndex = num + 1;
    }
    const newSkill: CharacterSkill = { ...skill, id: `${base}.${nextIndex}`, value: 0, slot: true, custom: true };
    const anchor = siblings.find((s) => s.id === skill.id) ?? siblings[siblings.length - 1] ?? skill;
    const lastIndex = ctx.character.skills.indexOf(anchor);
    ctx.character.skills.splice(lastIndex + 1, 0, newSkill);
    ctx.commit();
  });
}

/* ---------- Подвал ---------- */

function renderLegend(ctx: SheetContext): HTMLElement {
  const info = ctx.character.info;
  const cell = (label: string, value: number, set: (v: number) => void) =>
    el(
      "div",
      { cls: "cs-legend-cell" },
      el("span", { cls: "cs-line-label", text: label }),
      numberInput(value, (v) => {
        set(v);
        ctx.save();
      }, { onCommit: () => ctx.commit(), cls: "cs-legend-input" }),
    );

  return el(
    "div",
    { cls: "cs-legend" },
    cell("Репутация", info.reputation, (v) => (info.reputation = v)),
    cell("Уровень", info.level, (v) => (info.level = v)),
    cell("Опыт", info.experience, (v) => (info.experience = v)),
    cell("Сл. уровень", info.nextLevel, (v) => (info.nextLevel = v)),
  );
}
