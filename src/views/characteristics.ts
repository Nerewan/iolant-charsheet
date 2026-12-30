import { checkbox, el, hint, inlineText, numberInput, caretToEnd, type Child } from "../ui/dom.ts";
import {
  bar,
  barTool,
  createPopover,
  miniButton,
  numberSquare,
  page,
  panel,
  panelTight,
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
import { defaultEquipmentItem, skillBaseId, skillDisplayName, skillStatId } from "../model/character.ts";
import type { CharacterSkill, EquipmentItem } from "../model/types.ts";

/** Векторные значки интерфейса: разметка SVG. */
const SVG_NS = "http://www.w3.org/2000/svg";

/** Колонки навыков: порядок групп по столбцам бланка. */
const SKILL_COLUMNS: string[][] = [
  ["group.special", "group.reflexes"],
  ["group.intellect", "group.craft"],
  ["group.will", "group.appearance", "group.charisma", "group.constitution"],
  ["group.mystic", "group.expert"],
];

/** Группы без заголовка: экспертные строки идут продолжением «Мистического дара». */
const SKILL_GROUPS_WITHOUT_TITLE = new Set(["group.expert"]);

/** Сколько строк таблицы оружия показывать всегда (как на бланке). */
const WEAPON_ROWS = 5;

export function renderCharacteristics(ctx: SheetContext): HTMLElement {
  const c = ctx.character;

  return page(
    "cs-sheet-characteristics",
    sheetHeader(
      [
        { label: "Имя", value: c.name, onChange: (v) => (c.name = v), onCommit: () => ctx.commit(), wide: true },
        { label: "Прозвище", value: c.header.nickname, onChange: (v) => (c.header.nickname = v), onCommit: () => ctx.commit(), wide: true },
        { label: "Путь", value: c.header.path, onChange: (v) => (c.header.path = v), onCommit: () => ctx.commit() },
        { label: "Религия", value: c.header.religion, onChange: (v) => (c.header.religion = v), onCommit: () => ctx.commit() },
        { label: "Возраст", value: c.header.age, onChange: (v) => (c.header.age = v), onCommit: () => ctx.commit() },
        { label: "Раса", value: c.header.race, onChange: (v) => (c.header.race = v), onCommit: () => ctx.commit() },
      ],
      "sheet",
      { plain: true },
    ),
    el(
      "div",
      { cls: "cs-characteristics-main" },
      renderFateRail(ctx),
      el("div", { cls: "cs-characteristics-left" }, renderStats(ctx), renderResources(ctx)),
      el(
        "div",
        { cls: "cs-characteristics-right" },
        renderZones(ctx),
        // МТТ стоит слева от ранений: подпись над значением, далее сетка ранений.
        el("div", { cls: "cs-block" }, el("div", { cls: "cs-health-row" }, renderCombat(ctx), renderWounds(ctx))),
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

  for (const stat of ctx.config.stats.stats) {
    const total = ctx.stats[stat.id];
    if (!total) continue;
    const isLuck = stat.id === "stat.luck";
    const r = ctx.character.resources;

    // В квадрате — «база / итог» через косую черту, у Удачи — «было / осталось».
    const baseNode = el("span", { cls: "cs-stat-base", text: isLuck ? String(r.luck.max) : String(total.base) });
    const totalNode = el("span", {
      cls: ["cs-stat-total", !isLuck && total.total === 0 ? "cs-dead" : ""].filter(Boolean).join(" "),
      text: isLuck ? String(r.luck.left) : String(total.total),
    });
    const box = el("div", { cls: "cs-stat-box cs-stat-box--button" }, baseNode, totalNode);
    const sources = isLuck ? [] : statBonusSources(ctx.character, stat.id);
    let dirty = false;
    let summary: HTMLElement | null = null;

    // Разбор бонусов пересчитывается вместе с цифрой в квадрате.
    const summaryText = () =>
      [
        `Бонусы: ${total.bonus > 0 ? "+" : ""}${total.bonus}`,
        ...sources.map((source) => `${source.label}: ${source.value > 0 ? "+" : ""}${source.value}`),
        `Итог: ${(ctx.character.stats[stat.id] ?? 0) + total.bonus}`,
        (ctx.character.stats[stat.id] ?? 0) + total.bonus === 0 ? "0 — персонаж погиб" : "",
      ]
        .filter(Boolean)
        .join("\n");

    const refresh = () => {
      if (isLuck) {
        baseNode.setText(String(r.luck.max));
        totalNode.setText(String(r.luck.left));
        return;
      }
      const base = ctx.character.stats[stat.id] ?? 0;
      const value = base + total.bonus;
      baseNode.setText(String(base));
      totalNode.setText(String(value));
      totalNode.toggleClass("cs-dead", value === 0);
      summary?.setText(summaryText());
    };

    // Изменение в окне сразу меняет цифры в квадрате; лист пересчитывается при закрытии.
    const pop = createPopover(wrapper, (root) => {
      root.append(el("div", { cls: "cs-pop-title", text: stat.name }));

      // `read` возвращает значение после ограничений: поле показывает то, что записано в модели
      // (например, «Осталось» не может стать больше «было»).
      const counter = (label: string, value: number, set: (next: number) => void, read: () => number) => {
        const field = numberInput(value, (next) => {
          set(next);
          field.value = String(read());
          refresh();
        }, { cls: "cs-pop-input", min: 0, title: `${label}: прямой ввод` });
        // Счётчик берёт текущее значение из поля: после прямого ввода оно уже другое.
        const step = (delta: number) => {
          const wanted = Math.max(0, Math.round(Number(field.value) || 0) + delta);
          field.value = String(wanted);
          set(wanted);
          field.value = String(read());
          refresh();
        };
        root.append(
          popRow(label, miniButton("−", () => step(-1)), field, miniButton("+", () => step(1))),
        );
        return field;
      };

      if (isLuck) {
        let leftField: HTMLInputElement | null = null;
        counter("Было", r.luck.max, (next) => {
          r.luck.max = Math.max(0, Math.round(next) || 0);
          r.luck.left = Math.min(r.luck.left, r.luck.max);
          if (leftField) leftField.value = String(r.luck.left);
          dirty = true;
          ctx.save();
        }, () => r.luck.max);
        leftField = counter("Осталось", r.luck.left, (next) => {
          r.luck.left = Math.min(r.luck.max, Math.max(0, Math.round(next) || 0));
          dirty = true;
          ctx.save();
        }, () => r.luck.left);
        root.append(el("div", { cls: "cs-muted", text: "«Осталось» не больше «было». Переброс — 2, узнать бросок мастера — 1, +N к броску — N." }));
      } else {
        counter("Значение", ctx.character.stats[stat.id] ?? 0, (next) => {
          ctx.character.stats[stat.id] = Math.max(0, Math.round(next) || 0);
          dirty = true;
          ctx.save();
        }, () => ctx.character.stats[stat.id] ?? 0);
        summary = el("div", { cls: "cs-pop-text", text: summaryText() });
        root.append(summary);
      }
    }, () => {
      if (dirty) ctx.commit();
    });

    box.addEventListener("click", () => {
      pop.toggle();
    });

    hint(
      box,
      [
        stat.hint,
        isLuck ? "Нажмите, чтобы изменить «было / осталось»" : "Нажмите, чтобы изменить значение",
        isLuck ? `Было: ${r.luck.max}, осталось: ${r.luck.left}` : `Прокачиваемая часть: ${total.base}`,
        ...(!isLuck ? total.sources.map((s) => `${s.label}: ${s.value > 0 ? "+" : ""}${s.value}`) : []),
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
    el("span", { cls: "cs-square-label", text: label() }),
    box,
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
 * к верху основной сетки (`.cs-characteristics-main`), на 26 px ниже плашки «Характеристики».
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
      const icon = el("div", { cls: "cs-die", style: { "--die-color": color } });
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

  return el("div", { cls: "cs-square" }, el("span", { cls: "cs-square-label", text: "Судьба" }), box);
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
  // Плашка бланка: две строки, разделённые горизонтальной линией.
  // Нажатие на неё тоже открывает ввод броска 1d100, как и на ячейку зоны.
  const zonesBar = el(
    "div",
    { cls: "cs-bar cs-bar--zones cs-bar--button" },
    el("span", { cls: "cs-bar-title", text: "Зона поражения" }),
    el("span", { cls: "cs-zones-divider", attr: { "aria-hidden": "true" } }),
    el("span", { cls: "cs-bar-title", text: "Очки брони" }),
  );
  hint(zonesBar, "Нажмите, чтобы ввести бросок 1d100");
  const wrapper = el("div", { cls: "cs-block" }, el("div", { cls: "cs-zones-row" }, zonesBar, list));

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

  zonesBar.addEventListener("click", () => {
    hovered.setText("Бросок зоны поражения");
    detail.setText(roll === null ? "Бросок не задан: подсветки нет" : `1d100 = ${roll}`);
    pop.toggle();
  });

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

  // Перерисовка сетки под текущее значение `crossed` — без пересборки листа.
  const paint = (): void => {
    for (let index = 0; index < cells.length; index += 1) {
      cells[index]?.toggleClass("cs-wound-cell--crossed", index < crossed);
    }
    // Текущую стадию видно по выделенной полоске, отдельной подписи нет.
    const state = woundStageIndex(crossed, config);
    stageRows.forEach((row, index) => row.toggleClass("cs-wound-stage--current", index === state));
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

  const woundsPanel = hint(panel(grid), [
    "Ранения заполняются строго по порядку",
    "Клик или свайп вправо — зачеркнуть, влево — очистить",
    "Полная полоска не штрафует: ОГЛШ следующей стадии — с её первой ячейки",
  ].join("\n"));
  woundsPanel.addClass("cs-wounds-panel");
  return woundsPanel;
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

  // Все надетые виды оружия видны: таблица прокручивается, лист не удлиняется.
  // Пустые строки добиваются до пяти и сжимаются, если место нужно высоким строкам.
  const rows = el("div", { cls: "cs-weapons-rows" });
  body.append(rows);
  let shown = 0;
  for (const item of weapons) {
    if (!item.weapon) continue;
    rows.append(renderWeaponRow(ctx, item, damageNames));
    shown += 1;
  }
  for (let i = shown; i < WEAPON_ROWS; i += 1) {
    rows.append(el("div", { cls: "cs-table-row cs-table-empty" }, ...Array.from({ length: 10 }, () => el("span"))));
  }

  const title = bar("Оружие", [
    barTool("+", "Добавить оружие", () => {
      const item = defaultEquipmentItem("Новое оружие", "weapon", ctx.config);
      item.place = "V";
      ctx.character.equipment.push(item);
      ctx.commit();
      ctx.openWeapon(item);
    }),
  ]);
  title.addClass("cs-bar--left");

  return el("div", { cls: "cs-block cs-block--weapons" }, title, body);
}

/** Кубы с возможностью переноса перед «+» и «−»: «2d10» / «+3». */
function breakableDice(value: string): Child[] {
  const parts = value.split(/(?=[+−-])/).filter(Boolean);
  const nodes: Child[] = [];
  parts.forEach((part, index) => {
    if (index > 0) nodes.push(el("wbr"));
    nodes.push(part);
  });
  return nodes;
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

  // Сначала буква типа урона, затем кубы. Строка переносится после пробелов и перед «+»/«−».
  const damageCell = hint(
    el(
      "div",
      { cls: "cs-weapon-damage" },
      ...item.weapon.damages.map((entry) =>
        el("span", { cls: "cs-damage-entry" }, `${entry.typeId} `, ...breakableDice(entry.dice)),
      ),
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

      const block = el("div", {
        cls: ["cs-skill-group", groupId === "group.expert" ? "cs-skill-group--expert" : ""]
          .filter(Boolean)
          .join(" "),
      });
      // Кнопка «+» живёт в заголовке группы: строки навыков остаются без кнопок,
      // предварительную сумму ничто не перекрывает.
      const slots = slotSamples(skills);
      if (!SKILL_GROUPS_WITHOUT_TITLE.has(groupId)) {
        const title = el(
          "div",
          {
            cls: [
              "cs-skill-group-title",
              groupId === "group.special" ? "cs-skill-group-title--special" : "",
            ]
              .filter(Boolean)
              .join(" "),
          },
          el("span", { cls: "cs-skill-group-name", text: group.name }),
        );
        if (slots.length > 0) title.append(renderAddSlotButton(ctx, slots));
        block.append(title);
      } else {
        // У экспертной группы заголовка нет: служебная строка стоит на месте
        // разделительной черты и держит ту же кнопку справа.
        block.append(
          el(
            "div",
            { cls: "cs-skill-group-tools" },
            slots.length > 0 ? renderAddSlotButton(ctx, slots) : null,
          ),
        );
      }
      for (const skill of skills) block.append(renderSkillRow(ctx, skill));
      column.append(block);
    }
    wrapper.append(column);
  }

  // Плашки-заголовка нет: пояснение висит подсказкой на всей таблице.
  const block = el("div", { cls: "cs-block cs-block--skills" }, wrapper);
  return hint(
    block,
    "Предварительная сумма — {Характеристика} + {Навык} без куба 1d10. Штраф −3 при значении навыка ниже 1.",
  );
}

/** Характеристика навыка по конфигу: у слотов — по типу, у созданных строк — как у соседа. */
function defaultSkillStatId(ctx: SheetContext, skill: CharacterSkill): string | null {
  const def =
    ctx.config.skills.skills.find((entry) => entry.id === skill.id) ??
    ctx.config.skills.skills.find((entry) => skillBaseId(entry.id) === skillBaseId(skill.id));
  if (!def) return skill.statId;
  const group = ctx.config.skills.groups.find((entry) => entry.id === def.groupId);
  return def.statId ?? group?.statId ?? null;
}

function renderSkillRow(ctx: SheetContext, skill: CharacterSkill): HTMLElement {
  const check = computeSkillCheck(ctx.character, skill, {
    config: ctx.config,
    stats: ctx.stats,
    stress: ctx.character.resources.stress,
    oglsh: ctx.oglsh,
  });
  const invalid = skillValidation(ctx.character, skill);

  // Двойной клик (ПК) или долгое нажатие (мобильный) по названию выбирает
  // характеристику и сложность навыка — только для текущего персонажа.
  const statTip = `Двойной клик или долгое нажатие — характеристика и сложность (сейчас: ${check.statName})`;
  const nameNode = hint(
    el("span", { cls: "cs-skill-name", text: skill.name }),
    skill.slot ? statTip : `${skill.name}\n${statTip}`,
  );

  // У навыка-слота тип задан конфигом и не правится: игрок вписывает своё название рядом.
  // Название продолжает тип в общем потоке текста: строка заполняется целиком,
  // а перенос идёт по словам, без разрыва посередине слова.
  const slotName = skill.slot
    ? inlineText(skill.customName ?? "", (v) => {
        skill.customName = v;
        ctx.save();
      }, {
        onCommit: () => ctx.commit(),
        cls: "cs-skill-custom-name",
        title: "Название навыка",
      })
    : null;

  const dots = renderDifficultyDots(skill.difficulty);
  const row = el(
    "div",
    { cls: ["cs-skill-row", skill.slot ? "cs-skill-row--slot" : "", invalid ? "cs-invalid" : ""].filter(Boolean).join(" ") },
    dots,
    // Название и точечный пунктир до скобок: пунктир занимает остаток строки.
    el(
      "span",
      {
        cls: ["cs-skill-lead", skill.slot ? "cs-skill-lead--slot" : ""].filter(Boolean).join(" "),
        // Клик по пустому месту строки ставит каретку в название.
        on: slotName
          ? {
              click: (event) => {
                if (event.target !== event.currentTarget || !slotName) return;
                slotName.focus();
                caretToEnd(slotName);
              },
            }
          : undefined,
      },
      nameNode,
      // Пробел между типом и названием — место возможного переноса.
      slotName ? " " : null,
      slotName ?? el("span", { cls: "cs-skill-leader" }),
    ),
    el(
      "span",
      { cls: "cs-skill-paren" },
      "(",
      numberInput(skill.value, (v) => {
        skill.value = v;
        ctx.save();
      }, { onCommit: () => ctx.commit(), cls: "cs-skill-value", autofit: true, minWidth: 15 }),
      ")",
    ),
    hint(el("span", { cls: "cs-skill-pre", text: String(check.preSum) }), skillHint(check)),
  );
  let dirty = false;
  const statPicker = createPopover(row, (root) => {
    const defaultId = defaultSkillStatId(ctx, skill);
    const current = skillStatId(skill);
    root.append(el("div", { cls: "cs-pop-title", text: skillDisplayName(skill) }));

    // Сложность — от 1 до 9 (три ряда точек); поле и счётчики меняют точки сразу.
    const setDifficulty = (next: number) => {
      const value = Math.min(9, Math.max(1, Math.round(next) || 1));
      skill.difficulty = value;
      skill.difficultyOverride = value;
      diffField.value = String(value);
      fillDifficultyDots(dots, value);
      dirty = true;
      ctx.save();
    };
    const diffField = numberInput(skill.difficulty, setDifficulty, {
      cls: "cs-pop-input",
      min: 1,
      max: 9,
      title: "Сложность: прямой ввод",
    });
    root.append(
      popRow(
        "Сложность",
        miniButton("−", () => setDifficulty(skill.difficulty - 1), "Сложность на 1 меньше"),
        diffField,
        miniButton("+", () => setDifficulty(skill.difficulty + 1), "Сложность на 1 больше"),
      ),
    );
    root.append(el("div", { cls: "cs-pop-text", text: "Характеристика" }));
    const option = (label: string, active: boolean, value: string | null | undefined) => {
      const node = el("button", {
        cls: ["cs-pop-option", active ? "cs-pop-option--active" : ""].filter(Boolean).join(" "),
        text: label,
        on: {
          click: () => {
            skill.statIdOverride = value;
            ctx.commit();
          },
        },
      });
      root.append(node);
    };
    const defaultName = defaultId ? (ctx.stats[defaultId]?.name ?? "—") : "нет";
    option(`По умолчанию (${defaultName})`, skill.statIdOverride === undefined, undefined);
    option("Без характеристики", current === null && skill.statIdOverride !== undefined, null);
    for (const stat of ctx.config.stats.stats) {
      if (stat.id === "stat.luck") continue;
      option(stat.name, skill.statIdOverride !== undefined && current === stat.id, stat.id);
    }
    // Удаление — только у строк, созданных игроком кнопкой «+»: в самой строке
    // кнопки нет, иначе она перекрывает предварительную сумму.
    if (skill.custom) {
      root.append(
        el("button", {
          cls: "cs-btn cs-btn-small cs-btn-danger cs-skill-delete",
          text: "Удалить навык",
          on: {
            click: () => {
              ctx.character.skills = ctx.character.skills.filter((s) => s.id !== skill.id);
              ctx.commit();
            },
          },
        }),
      );
    }
  }, () => {
    // Сложность уже сохранена; лист пересчитывается при закрытии окна.
    if (dirty) ctx.commit();
  });
  const openStatPicker = () => {
    statPicker.toggle();
  };
  nameNode.addEventListener("dblclick", openStatPicker);
  bindLongPress(nameNode, openStatPicker);

  if (invalid) hint(row, invalid);
  return row;
}

function difficultyDotRows(difficulty: number): HTMLElement[] {
  // Обычная сложность 1 точек не даёт, повышенная — по одной точке на единицу сложности.
  const value = Math.max(1, Math.round(difficulty));
  const count = value > 1 ? value : 0;
  // Ряды идут по 3 точки; следующий ряд появляется сверху, поэтому первый ряд — нижний.
  const rows = Math.ceil(count / 3);
  const list: HTMLElement[] = [];
  for (let back = 0; back < rows; back += 1) {
    const rowIndex = rows - 1 - back;
    const inRow = Math.min(3, count - rowIndex * 3);
    const row = el("span", { cls: "cs-dot-row" });
    for (let i = 0; i < inRow; i += 1) row.append(el("span", { cls: "cs-dot" }));
    list.push(row);
  }
  return list;
}

function difficultyHint(difficulty: number): string {
  const value = Math.max(1, Math.round(difficulty));
  const count = value > 1 ? value : 0;
  return `Сложность изучения: ${value}\nТочек: ${count} (по 3 в строке, новый ряд выше)\nМеняется по двойному клику на названии`;
}

/** Перерисовывает точки в готовом блоке: сложность меняется прямо в окне навыка. */
function fillDifficultyDots(node: HTMLElement, difficulty: number): void {
  node.replaceChildren(...difficultyDotRows(difficulty));
  hint(node, difficultyHint(difficulty));
}

function renderDifficultyDots(difficulty: number): HTMLElement {
  const dots = el("span", { cls: "cs-difficulty" });
  fillDifficultyDots(dots, difficulty);
  return dots;
}

/** Образцы слотов группы: по одному на тип (`skill.arts`, `skill.aspect`…). */
function slotSamples(skills: CharacterSkill[]): CharacterSkill[] {
  const seen = new Set<string>();
  const list: CharacterSkill[] = [];
  for (const skill of skills) {
    if (!skill.slot) continue;
    const base = skillBaseId(skill.id);
    if (seen.has(base)) continue;
    seen.add(base);
    list.push(skill);
  }
  return list;
}

/** Значок «плюс в скруглённом квадрате»: контур и крест рисуются цветом текста. */
function addSlotIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", "cs-skill-add__icon");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  // Темы Obsidian красят svg сплошной заливкой — гасим её и атрибутом, и инлайном.
  svg.setAttribute("fill", "none");
  svg.style.fill = "none";
  const box = document.createElementNS(SVG_NS, "rect");
  box.setAttribute("x", "2.25");
  box.setAttribute("y", "2.25");
  box.setAttribute("width", "11.5");
  box.setAttribute("height", "11.5");
  box.setAttribute("rx", "3");
  box.setAttribute("fill", "none");
  box.setAttribute("stroke", "currentColor");
  box.setAttribute("stroke-width", "1.4");
  const vertical = document.createElementNS(SVG_NS, "line");
  vertical.setAttribute("x1", "8");
  vertical.setAttribute("y1", "5.1");
  vertical.setAttribute("x2", "8");
  vertical.setAttribute("y2", "10.9");
  vertical.setAttribute("stroke", "currentColor");
  vertical.setAttribute("stroke-width", "1.4");
  vertical.setAttribute("stroke-linecap", "round");
  const horizontal = document.createElementNS(SVG_NS, "line");
  horizontal.setAttribute("x1", "5.1");
  horizontal.setAttribute("y1", "8");
  horizontal.setAttribute("x2", "10.9");
  horizontal.setAttribute("y2", "8");
  horizontal.setAttribute("stroke", "currentColor");
  horizontal.setAttribute("stroke-width", "1.4");
  horizontal.setAttribute("stroke-linecap", "round");
  svg.append(box, vertical, horizontal);
  return svg;
}

/**
 * Кнопка добавления навыка в заголовке группы (Фехтование, Знание языка, Школа, Аспект, Эксперт и т.п.).
 * Один тип слота — строка добавляется сразу; несколько — сначала выбор типа.
 */
function renderAddSlotButton(ctx: SheetContext, samples: CharacterSkill[]): HTMLElement {
  const only = samples.length === 1 ? samples[0] : null;
  const label = only ? `Добавить навык: ${only.name}` : "Добавить навык";
  const button = hint(
    el("button", {
      cls: "cs-skill-add",
      attr: { type: "button", "aria-label": label },
    }, addSlotIcon()),
    label,
  );
  if (only) {
    button.addEventListener("click", () => addSlotRow(ctx, only));
    return button;
  }
  const picker = createPopover(button, (root) => {
    root.append(el("div", { cls: "cs-pop-title", text: "Добавить навык" }));
    for (const sample of samples) {
      root.append(
        el("button", {
          cls: "cs-pop-option",
          text: sample.name,
          on: { click: () => addSlotRow(ctx, sample) },
        }),
      );
    }
  });
  button.addEventListener("click", () => picker.toggle());
  return button;
}

/** Новая строка слота того же типа: `skill.arts.1` → `skill.arts.2`. */
function addSlotRow(ctx: SheetContext, sample: CharacterSkill): void {
  const base = skillBaseId(sample.id);
  const siblings = ctx.character.skills.filter((s) => skillBaseId(s.id) === base && s.slot);
  let nextIndex = 1;
  for (const sibling of siblings) {
    const num = Number(sibling.id.slice(base.length + 1));
    if (Number.isFinite(num) && num >= nextIndex) nextIndex = num + 1;
  }
  const newSkill: CharacterSkill = {
    ...sample,
    id: `${base}.${nextIndex}`,
    value: 0,
    slot: true,
    custom: true,
    customName: "",
    difficultyOverride: undefined,
    statIdOverride: undefined,
  };
  // Новая строка встаёт вслед за последней строкой своего типа в группе.
  const anchor = siblings[siblings.length - 1] ?? sample;
  const found = ctx.character.skills.indexOf(anchor);
  const at = found < 0 ? ctx.character.skills.length : found + 1;
  ctx.character.skills.splice(at, 0, newSkill);
  ctx.commit();
}

/* ---------- Подвал ---------- */

function renderLegend(ctx: SheetContext): HTMLElement {
  const info = ctx.character.info;
  const cell = (label: string, value: number, set: (v: number) => void) =>
    el(
      "div",
      { cls: "cs-legend-cell cs-plain-field" },
      el("span", { cls: "cs-line-label", text: label }),
      numberInput(value, (v) => {
        set(v);
        ctx.save();
      }, { onCommit: () => ctx.commit(), cls: ["cs-legend-input", "cs-plain-input"] }),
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
