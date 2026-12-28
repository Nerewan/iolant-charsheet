import { el, hint, numberInput, textInput, button, iconButton } from "../ui/dom.ts";
import { section, labeled, emptyRow, type SheetContext } from "./common.ts";
import { computeDerived } from "../calc/derived.ts";
import { armorHint, computeArmor } from "../calc/armor.ts";
import { computeMtt } from "../calc/mtt.ts";
import { computeWounds } from "../calc/wounds.ts";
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
import type { CharacterSkill } from "../model/types.ts";

export function renderSheet1(ctx: SheetContext): HTMLElement {
  return el(
    "div",
    { cls: "cs-sheet cs-sheet-1" },
    renderHeader(ctx),
    el("div", { cls: "cs-columns" }, renderStats(ctx), renderCharacterInfo(ctx)),
    el("div", { cls: "cs-columns" }, renderZones(ctx), renderWounds(ctx)),
    renderWeapons(ctx),
    renderSkills(ctx),
  );
}

/* ---------- Шапка ---------- */

function renderHeader(ctx: SheetContext): HTMLElement {
  const c = ctx.character;
  const fields: [string, string, (v: string) => void][] = [
    ["Имя", c.name, (v) => (c.name = v)],
    ["Прозвище", c.header.nickname, (v) => (c.header.nickname = v)],
    ["Путь", c.header.path, (v) => (c.header.path = v)],
    ["Религия", c.header.religion, (v) => (c.header.religion = v)],
    ["Возраст", c.header.age, (v) => (c.header.age = v)],
    ["Раса", c.header.race, (v) => (c.header.race = v)],
  ];
  const grid = el("div", { cls: "cs-header-grid" });
  for (const [label, value, setter] of fields) {
    grid.append(
      labeled(
        label,
        textInput(value, (v) => {
          setter(v);
          ctx.save();
        }, { onCommit: () => ctx.commit() }),
      ),
    );
  }
  return section("Персонаж", "cs-section-header", grid);
}

/* ---------- Характеристики ---------- */

function renderStats(ctx: SheetContext): HTMLElement {
  const rows = el("div", { cls: "cs-stat-list" });

  for (const stat of ctx.config.stats.stats) {
    const total = ctx.stats[stat.id];
    const sources = statBonusSources(ctx.character, stat.id);
    const box = el(
      "div",
      { cls: "cs-stat-box" },
      numberInput(total.base, (v) => {
        ctx.character.stats[stat.id] = v;
        ctx.save();
      }, { onCommit: () => ctx.commit(), cls: "cs-stat-base" }),
      el("span", { cls: "cs-slash", text: "/" }),
      el("span", { cls: ["cs-stat-total", total.total === 0 ? "cs-dead" : ""].join(" "), text: String(total.total) }),
    );
    const label = hint(
      el("span", { cls: "cs-stat-name", text: stat.name }),
      [
        stat.hint,
        `Прокачиваемая часть: ${total.base}`,
        ...sources.map((s) => `${s.label}: ${s.value > 0 ? "+" : ""}${s.value}`),
        `Итог: ${total.total}`,
        total.total === 0 ? "0 — персонаж погиб" : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
    rows.append(el("div", { cls: "cs-stat-row" }, label, box));
  }

  return section("Характеристики", "cs-section-stats", rows, renderDerived(ctx));
}

function renderDerived(ctx: SheetContext): HTMLElement {
  const values = computeDerived(ctx.config, ctx.stats);
  const list = el("div", { cls: "cs-derived-list" });

  for (const entry of values) {
    const isEnergy = entry.def.priestAlternative && ctx.character.resources.priest;
    if (isEnergy) {
      const input = numberInput(ctx.character.resources.obm, (v) => {
        ctx.character.resources.obm = v;
        ctx.save();
      }, { onCommit: () => ctx.commit() });
      list.append(
        labeled("ОБМ", input, "cs-derived-row"),
        el("div", { cls: "cs-derived-hint", text: "Очки божественной милости (вместо Энергии)" }),
      );
      continue;
    }
    if (entry.def.id === "derived.energy") {
      const input = numberInput(ctx.character.resources.energy || entry.value, (v) => {
        ctx.character.resources.energy = v;
        ctx.save();
      }, { onCommit: () => ctx.commit() });
      const label = hint(el("span", { cls: "cs-field-label", text: `Энергия (${entry.def.label})` }), entry.def.hint);
      list.append(el("div", { cls: "cs-derived-row" }, label, input));
      continue;
    }
    list.append(
      hint(
        el(
          "div",
          { cls: "cs-derived-row" },
          el("span", { cls: "cs-field-label", text: `${entry.def.name} (${entry.def.label})` }),
          el("span", { cls: "cs-derived-value", text: String(entry.value) }),
        ),
        entry.def.hint,
      ),
    );
  }
  return el("div", { cls: "cs-subsection" }, el("div", { cls: "cs-subtitle", text: "Производные" }), list);
}

/* ---------- Ресурсы ---------- */

function renderCharacterInfo(ctx: SheetContext): HTMLElement {
  const c = ctx.character;
  const r = c.resources;
  const mtt = computeMtt(c, ctx.config, ctx.stats);

  const fateBox = el(
    "div",
    { cls: "cs-fate-box" },
    renderFateDice(ctx),
    el(
      "div",
      { cls: "cs-fate-main" },
      el("span", { cls: "cs-field-label", text: "Судьба" }),
      hint(
        el("div", { cls: "cs-fate-value", text: String(r.fate) }),
        "Кубы судьбы, вытянутые в начале сессии.\nДвойной клик (или долгое нажатие) — настройки.",
      ),
    ),
  );
  fateBox.addEventListener("dblclick", () => ctx.openFate());
  bindLongPress(fateBox, () => ctx.openFate());

  const luck = el("div", { cls: "cs-luck" });
  const luckValue = el("div", { cls: "cs-luck-value", text: `${r.luck.max} / ${r.luck.left}` });
  const luckControls = el(
    "div",
    { cls: "cs-luck-controls" },
    el("span", { cls: "cs-luck-label", text: "было" }),
    iconButton("−", "Уменьшить «было»", () => {
      r.luck.max = Math.max(0, r.luck.max - 1);
      ctx.commit();
    }),
    iconButton("+", "Увеличить «было»", () => {
      r.luck.max += 1;
      ctx.commit();
    }),
    el("span", { cls: "cs-luck-label", text: "осталось" }),
    iconButton("−", "Уменьшить «осталось»", () => {
      r.luck.left = Math.max(0, r.luck.left - 1);
      ctx.commit();
    }),
    iconButton("+", "Увеличить «осталось»", () => {
      r.luck.left += 1;
      ctx.commit();
    }),
  );
  luck.append(luckValue, luckControls);
  luckValue.addEventListener("click", () => luck.classList.toggle("cs-luck--open"));
  hint(luckValue, "Нажмите, чтобы показать управление счётчиками");

  const resources = el(
    "div",
    { cls: "cs-resource-grid" },
    labeled("Удача", luck),
    labeled("Душа", numberField(ctx, r.soul, (v) => (r.soul = v), 100)),
    labeled("Порча", numberField(ctx, r.corruption, (v) => (r.corruption = v))),
    labeled("Стресс", hint(numberField(ctx, r.stress, (v) => (r.stress = v)), stressHint(r.stress, ctx.stats["stat.will"]?.total ?? 0))),
    labeled("Бессонница", numberField(ctx, r.insomnia, (v) => (r.insomnia = v))),
    labeled("Истощение", numberField(ctx, r.exhaustion, (v) => (r.exhaustion = v))),
    labeled(
      "Жрец (ОБМ)",
      el("input", {
        cls: "cs-check",
        attr: { type: "checkbox" },
        on: {
          change: (ev) => {
            r.priest = (ev.target as HTMLInputElement).checked;
            ctx.commit();
          },
        },
      }),
    ),
  );

  const mttRow = el(
    "div",
    { cls: "cs-mtt" },
    hint(
      el("div", { cls: "cs-mtt-value", text: formatSigned(mtt.total) }),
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
    ),
    el(
      "div",
      { cls: "cs-mtt-fields" },
      labeled("Особ.", numberInput(c.mtt.feature, (v) => {
        c.mtt.feature = v;
        ctx.save();
      }, { onCommit: () => ctx.commit() })),
      labeled("Предм.", numberInput(c.mtt.item, (v) => {
        c.mtt.item = v;
        ctx.save();
      }, { onCommit: () => ctx.commit() })),
      labeled("Мастер", numberInput(c.mtt.gm, (v) => {
        c.mtt.gm = v;
        ctx.save();
      }, { onCommit: () => ctx.commit() })),
      labeled("Ручн.", numberInput(c.mtt.override ?? 0, (v) => {
        c.mtt.override = v === 0 ? null : v;
        ctx.save();
      }, { onCommit: () => ctx.commit() })),
    ),
  );

  const info = el(
    "div",
    { cls: "cs-info-grid" },
    labeled("Репутация", numberField(ctx, c.info.reputation, (v) => (c.info.reputation = v))),
    labeled("Уровень", numberField(ctx, c.info.level, (v) => (c.info.level = v))),
    labeled("Опыт", numberField(ctx, c.info.experience, (v) => (c.info.experience = v))),
    labeled("Сл. уровень", numberField(ctx, c.info.nextLevel, (v) => (c.info.nextLevel = v))),
  );

  return section("Ресурсы", "cs-section-resources", fateBox, resources, mttRow, info);
}

function numberField(ctx: SheetContext, value: number, setter: (v: number) => void, max?: number): HTMLInputElement {
  return numberInput(value, (v) => {
    setter(v);
    ctx.save();
  }, { onCommit: () => ctx.commit(), max });
}

function formatSigned(value: number): string {
  return value > 0 ? `-${value}` : String(value);
}

/* ---------- Кубы судьбы ---------- */

function renderFateDice(ctx: SheetContext): HTMLElement {
  const column = el("div", { cls: "cs-fate-dice" });
  const r = ctx.character.resources;
  for (const die of ctx.config.fateDice.dice) {
    const total = r.fateDice[die.id] ?? 0;
    const spent = r.fateDiceSpent[die.id] ?? 0;
    const remaining = Math.max(0, total - spent);
    for (let i = 0; i < remaining; i += 1) {
      const color = ctx.plugin.settings.dieColors[die.id] ?? die.color;
      const icon = el("div", {
        cls: "cs-die",
        text: die.code,
        style: { background: color },
      });
      hint(icon, `${die.name}: ${die.hint}\nДвойной клик или долгое нажатие — потратить`);
      const spend = () => {
        r.fateDiceSpent[die.id] = Math.min(total, (r.fateDiceSpent[die.id] ?? 0) + 1);
        ctx.commit();
      };
      icon.addEventListener("dblclick", spend);
      bindLongPress(icon, spend);
      column.append(icon);
    }
  }
  if (column.childElementCount === 0) column.append(el("div", { cls: "cs-die-empty", text: "—" }));
  return column;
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
  for (const event of ["pointerup", "pointerleave", "pointercancel"]) {
    target.addEventListener(event, stop);
  }
}

/* ---------- Зоны и ОБ ---------- */

function renderZones(ctx: SheetContext): HTMLElement {
  const armor = computeArmor(ctx.character, ctx.config);
  const roll = ctx.character.zoneRoll;
  const rollInput = numberInput(roll ?? 0, (v) => {
    ctx.character.zoneRoll = v > 0 ? Math.min(100, Math.max(1, Math.round(v))) : null;
    ctx.save();
  }, { onCommit: () => ctx.commit(), min: 1, max: 100, cls: "cs-zone-roll" });
  const rollRow = el(
    "div",
    { cls: "cs-zone-roll-row" },
    hint(el("span", { cls: "cs-field-label", text: "Бросок 1d100" }), "Введите результат броска, чтобы подсветить зону попадания"),
    rollInput,
    button("сброс", () => {
      ctx.character.zoneRoll = null;
      ctx.commit();
    }, "cs-btn-small"),
  );

  const table = el("div", { cls: "cs-zone-table" });
  table.append(
    el(
      "div",
      { cls: "cs-zone-table-head" },
      el("span", { text: "Зона" }),
      el("span", { text: "d100" }),
      el("span", { text: "×урон" }),
      el("span", { text: "ОБ" }),
    ),
  );
  for (const zone of ctx.config.hitZones.zones) {
    const zoneArmor = armor[zone.id];
    const hit = roll !== null && roll >= zone.from && roll <= zone.to;
    table.append(
      el(
        "div",
        { cls: ["cs-zone-table-row", hit ? "cs-zone-table-row--hit" : ""].join(" ") },
        el("span", { text: zone.name }),
        el("span", { cls: "cs-muted", text: `${zone.from}–${zone.to}` }),
        el("span", { cls: "cs-muted", text: zone.coef > 1 ? `×${zone.coef}` : "×1" }),
        hint(el("span", { cls: "cs-zone-ob", text: String(zoneArmor.total) }), armorHint(zoneArmor)),
      ),
    );
  }
  return section("Зона поражения / Очки брони", "cs-section-zones", rollRow, table);
}

/* ---------- Ранения ---------- */

function renderWounds(ctx: SheetContext): HTMLElement {
  const wounds = computeWounds(ctx.character, ctx.config);
  const grid = el("div", { cls: "cs-wounds" });
  const cells: HTMLDivElement[] = [];
  let paint: boolean | null = null;
  let touched = new Set<number>();
  let lastIndex = -1;

  const apply = (index: number, value: boolean) => {
    if (ctx.character.wounds[index] === value) return;
    ctx.character.wounds[index] = value;
    cells[index]?.toggleClass("cs-wound-cell--crossed", value);
  };

  ctx.config.wounds.stages.forEach((stage, stageIndex) => {
    const row = el(
      "div",
      { cls: ["cs-wound-row", stageIndex === wounds.stageIndex ? "cs-wound-row--current" : ""].join(" ") },
      el("span", { cls: "cs-wound-name", text: `${stage.name} (ОГЛШ ${stage.oglsh})` }),
    );
    for (let i = 0; i < ctx.config.wounds.cellsPerStage; i += 1) {
      const index = stageIndex * ctx.config.wounds.cellsPerStage + i;
      const cell = el("div", {
        cls: ["cs-wound-cell", ctx.character.wounds[index] ? "cs-wound-cell--crossed" : ""].join(" "),
        attr: { "data-index": index },
      });
      cells[index] = cell;
      cell.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        paint = null;
        touched = new Set([index]);
        lastIndex = index;
        apply(index, !ctx.character.wounds[index]);
        cell.setPointerCapture?.(ev.pointerId);
      });
      cell.addEventListener("pointerenter", () => {
        if (lastIndex === -1 || touched.has(index)) return;
        if (paint === null) paint = index > lastIndex;
        touched.add(index);
        apply(index, paint);
        lastIndex = index;
      });
      row.append(cell);
    }
    grid.append(row);
  });

  grid.addEventListener("pointermove", (ev) => {
    if (lastIndex === -1) return;
    const target = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
    const index = target?.dataset?.index ? Number(target.dataset.index) : null;
    if (index === null || Number.isNaN(index) || touched.has(index)) return;
    if (paint === null) paint = index > lastIndex;
    touched.add(index);
    apply(index, paint);
    lastIndex = index;
  });

  const finish = () => {
    if (lastIndex === -1) return;
    lastIndex = -1;
    paint = null;
    touched = new Set();
    ctx.commit();
  };
  for (const event of ["pointerup", "pointercancel", "pointerleave"]) grid.addEventListener(event, finish);

  return section(
    "Полученные ранения",
    "cs-section-wounds",
    el(
      "div",
      { cls: "cs-wound-status" },
      hint(
        el("span", { cls: "cs-wound-stage", text: `${wounds.stage.name} · ОГЛШ ${wounds.oglsh}` }),
        `Зачёркнуто ячеек: ${wounds.crossed} из ${wounds.total}\nШтраф ко всем броскам: -${wounds.oglsh}\n\nСвайп слева-направо — зачеркнуть, справа-налево — очистить`,
      ),
      el("span", { cls: "cs-muted", text: "свайп → зачеркнуть, ← очистить" }),
    ),
    grid,
  );
}

/* ---------- Оружие ---------- */

function renderWeapons(ctx: SheetContext): HTMLElement {
  const body = el("div", { cls: "cs-weapons" });
  const weapons = ctx.character.equipment.filter((item) => item.kind === "weapon" && item.place === "V");

  const head = el(
    "div",
    { cls: "cs-weapon-row cs-weapon-row--head" },
    hint(el("span", { text: "" }), "Предварительный бонус к проверке броска"),
    ...["Название", "Тип", "Точ.", "Зам.", "Урон", "Ск.", "Над.", "Дальн.", "Особое"].map((t) => el("span", { text: t })),
  );
  body.append(head);

  if (weapons.length === 0) body.append(emptyRow("Нет надетого оружия (место хранения V на листе 2)"));

  for (const item of weapons) {
    if (!item.weapon) continue;
    const check = computeWeaponCheck(ctx.character, item, {
      config: ctx.config,
      stats: ctx.stats,
      stress: ctx.character.resources.stress,
      oglsh: ctx.oglsh,
    });
    const bonusCell = hint(el("div", { cls: "cs-weapon-bonus", text: String(check.total) }), weaponHint(check));
    const nameCell = el("span", { cls: "cs-link", text: item.name || "Без названия" });
    nameCell.addEventListener("click", () => ctx.openWeapon(item));

    const damageNames = new Map(ctx.config.damageTypes.types.map((type) => [type.id, type.name]));
    const damageCell = hint(
      el(
        "div",
        { cls: "cs-weapon-damage" },
        ...item.weapon.damages.map((entry) =>
          el("span", { cls: "cs-damage-entry", text: `${entry.dice} ${entry.typeId}` }),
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
      bonusDefs.length + (item.weapon.special ? 1 : 0) > 0
        ? [
            ...bonusDefs.map((def) => `${def.name}: ${def.hint}`),
            item.weapon.special,
          ]
            .filter(Boolean)
            .join("\n")
        : "—",
    );

    body.append(
      el(
        "div",
        { cls: "cs-weapon-row" },
        bonusCell,
        nameCell,
        el("span", { text: item.weapon.typeId }),
        el("span", { cls: "cs-num-cell", text: formatPlus(item.weapon.accuracy) }),
        el("span", { text: item.weapon.notice }),
        damageCell,
        el("span", { cls: "cs-num-cell", text: String(item.weapon.speed) }),
        el("span", { text: item.weapon.reliability }),
        el("span", { text: item.weapon.range }),
        specialCell,
      ),
    );
  }

  const addButton = button("+ оружие", () => {
    const item = defaultEquipmentItem("Новое оружие", "weapon", ctx.config);
    item.place = "V";
    ctx.character.equipment.push(item);
    ctx.commit();
    ctx.openWeapon(item);
  });

  return section("Оружие", "cs-section-weapons", body, el("div", { cls: "cs-section-actions" }, addButton));
}

function formatPlus(value: number): string {
  if (value === 0) return "0";
  return value > 0 ? `+${value}` : String(value);
}

/* ---------- Навыки ---------- */

function renderSkills(ctx: SheetContext): HTMLElement {
  const wrapper = el("div", { cls: "cs-skills" });

  for (const group of ctx.config.skills.groups) {
    const skills = ctx.character.skills.filter((skill) => skill.groupId === group.id);
    if (skills.length === 0) continue;
    const block = el("div", { cls: "cs-skill-group" });
    block.append(el("div", { cls: "cs-skill-group-title", text: group.name }));

    for (const skill of skills) {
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

      const dots = renderDifficultyDots(skill.difficulty);
      const row = el(
        "div",
        { cls: ["cs-skill-row", invalid ? "cs-invalid" : ""].join(" ") },
        dots,
        nameNode,
        numberInput(skill.value, (v) => {
          skill.value = v;
          ctx.save();
        }, { onCommit: () => ctx.commit(), cls: "cs-skill-value" }),
        hint(el("span", { cls: "cs-skill-pre", text: String(check.preSum) }), skillHint(check)),
        renderAddSlotButton(ctx, skill),
        skill.custom ? iconButton("✕", "Удалить навык", () => {
          ctx.character.skills = ctx.character.skills.filter((s) => s.id !== skill.id);
          ctx.commit();
        }) : el("span", { cls: "cs-icon-spacer" }),
      );
      if (invalid) hint(row, invalid);
      block.append(row);
    }
    wrapper.append(block);
  }

  return section(
    "Навыки",
    "cs-section-skills",
    el("div", { cls: "cs-muted cs-skills-note", text: "Предварительная сумма — {Характеристика} + {Навык} без куба 1d10. Штраф −3 при значении навыка ниже 1." }),
    wrapper,
  );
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
  if (count > 0) hint(dots, `Коэффициент сложности прокачки: ×${difficulty}\nТочек: ${count} (по 3 в столбце — как на кубике d6)`);
  return dots;
}

/** Кнопка «+» для навыков-слотов (Фехтование, Знание языка, Школа, Аспект, Эксперт и т.п.). */
function renderAddSlotButton(ctx: SheetContext, skill: CharacterSkill): HTMLElement {
  if (!skill.slot) return el("span", { cls: "cs-icon-spacer" });
  const match = /^(skill\.[a-zA-Z]+)\.(\d+)$/.exec(skill.id);
  if (!match) return el("span", { cls: "cs-icon-spacer" });
  const base = match[1];
  return iconButton("+", "Добавить ещё один такой навык", () => {
    const siblings = ctx.character.skills.filter((s) => /^skill\.[a-zA-Z]+\.\d+$/.test(s.id) && s.id.startsWith(`${base}.`));
    let nextIndex = 1;
    for (const sibling of siblings) {
      const num = Number(sibling.id.slice(base.length + 1));
      if (Number.isFinite(num) && num >= nextIndex) nextIndex = num + 1;
    }
    const newSkill: CharacterSkill = {
      ...skill,
      id: `${base}.${nextIndex}`,
      value: 0,
      slot: true,
      custom: true,
    };
    const anchor = siblings.find((s) => s.id === skill.id) ?? siblings[siblings.length - 1] ?? skill;
    const lastIndex = ctx.character.skills.indexOf(anchor);
    ctx.character.skills.splice(lastIndex + 1, 0, newSkill);
    ctx.commit();
  });
}
