import assert from "node:assert/strict";
import { test } from "node:test";

import { computeArmor } from "../src/calc/armor.ts";
import { computeDerived } from "../src/calc/derived.ts";
import { fateDiceTotal, fateState, normalizeFateDice } from "../src/calc/fate.ts";
import { computeMtt } from "../src/calc/mtt.ts";
import { computeSkillCheck, computeWeaponCheck, weaponHint } from "../src/calc/skills.ts";
import { computeStats } from "../src/calc/stats.ts";
import { stressPenalty } from "../src/calc/stress.ts";
import { computeWounds, woundClickCrossed, woundDragCrossed } from "../src/calc/wounds.ts";
import {
  defaultCharacter,
  defaultEquipmentItem,
  migrateCharacter,
  skillDisplayName,
} from "../src/model/character.ts";
import { BUNDLED_CONFIG } from "../src/config/index.ts";
import type { Character, ConfigBundle } from "../src/model/types.ts";

const config = BUNDLED_CONFIG;

function makeCharacter(overrides: (char: Character) => void = () => {}): Character {
  const char = defaultCharacter("test", "Тест", config as ConfigBundle);
  for (const id of Object.keys(char.stats)) char.stats[id] = 5;
  overrides(char);
  return char;
}

function skillId(char: Character, name: string): string {
  const skill = char.skills.find((entry) => entry.name === name);
  assert.ok(skill, `навык «${name}» должен быть в персонаже по умолчанию`);
  return skill.id;
}

test("характеристики: итог = база + бонусы особенности", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.reflexes"] = 6;
    c.features.push({
      id: "f",
      name: "Ловкач",
      description: "",
      bonuses: [{ label: "Рефлексы", value: 2, kind: "stat", targetId: "stat.reflexes" }],
    });
  });
  const stats = computeStats(char, config);
  assert.equal(stats["stat.reflexes"].base, 6);
  assert.equal(stats["stat.reflexes"].bonus, 2);
  assert.equal(stats["stat.reflexes"].total, 8);
});

test("производные: энергия, ОД, бег, прыжок, перенос, подъём", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.constitution"] = 5;
    c.stats["stat.mobility"] = 4;
  });
  const derived = computeDerived(config, computeStats(char, config));
  const byId = new Map(derived.map((entry) => [entry.def.id, entry.value]));
  assert.equal(byId.get("derived.energy"), 10);
  assert.equal(byId.get("derived.ap"), 2);
  assert.equal(byId.get("derived.run"), 12);
  assert.equal(byId.get("derived.jump"), 3);
  assert.equal(byId.get("derived.carry"), 50);
  assert.equal(byId.get("derived.lift"), 200);
});

test("ОБ: слои брони складываются через корень k-й степени", () => {
  const char = makeCharacter((c) => {
    const cuirass = defaultEquipmentItem("Кираса", "armor", config);
    cuirass.place = "V";
    cuirass.armor!.layer = 1;
    cuirass.armor!.ob["zone.chest"] = 22;
    const gambeson = defaultEquipmentItem("Поддоспешник", "armor", config);
    gambeson.place = "V";
    gambeson.armor!.layer = 2;
    gambeson.armor!.ob["zone.chest"] = 9;
    c.equipment.push(cuirass, gambeson);
  });
  const armor = computeArmor(char, config);
  assert.equal(armor["zone.chest"].total, 25);
  assert.equal(armor["zone.chest"].layers.length, 2);
  assert.equal(armor["zone.head"].total, 0);
});

test("ОБ: третий слой — кубический корень", () => {
  const char = makeCharacter((c) => {
    c.equipment.push(
      makeArmor("Первый", 1, 8),
      makeArmor("Второй", 2, 4),
      makeArmor("Третий", 3, 27),
    );
  });
  const armor = computeArmor(char, config);
  assert.equal(armor["zone.chest"].total, 8 + 2 + 3);
});

function makeArmor(name: string, layer: number, ob: number) {
  const item = defaultEquipmentItem(name, "armor", config);
  item.place = "V";
  item.armor!.layer = layer;
  item.armor!.ob["zone.chest"] = ob;
  return item;
}

test("МТТ: сумма модификаторов выводится как -N", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.constitution"] = 5;
    c.info.level = 1;
    c.mtt.feature = 1;
    c.mtt.item = 1;
    c.mtt.gm = 0;
  });
  const mtt = computeMtt(char, config, computeStats(char, config));
  assert.equal(mtt.cons, -2, "таблица телосложения 5-6 → -2");
  assert.equal(mtt.level, config.mtt.level[0]?.value ?? 0);
  assert.equal(mtt.total, mtt.cons + mtt.level + 1 + 1);
});

test("МТТ: ручное переопределение важнее расчёта", () => {
  const char = makeCharacter((c) => {
    c.mtt.override = -7;
  });
  const mtt = computeMtt(char, config, computeStats(char, config));
  assert.equal(mtt.total, -7);
});

test("ранения: штраф включается только при переходе на следующую полоску", () => {
  const char = makeCharacter();
  const cells = config.wounds.cellsPerStage;
  const stateAt = (count: number) => {
    char.wounds = char.wounds.map((_, index) => index < count);
    return computeWounds(char, config);
  };

  assert.equal(stateAt(0).stageIndex, 0);
  assert.equal(stateAt(1).oglsh, 0);
  assert.equal(stateAt(cells).stageIndex, 0, "полная полоска сама по себе штраф не даёт");
  assert.equal(stateAt(cells).oglsh, config.wounds.stages[0].oglsh);
  assert.equal(stateAt(cells + 1).stageIndex, 1);
  assert.equal(stateAt(cells + 1).oglsh, config.wounds.stages[1].oglsh);
  assert.equal(stateAt(cells * 2).stageIndex, 1);
  assert.equal(stateAt(cells * 2 + 1).stageIndex, 2);
});

test("ранения: последняя стадия — с первой ячейки своей полоски", () => {
  const char = makeCharacter();
  const cells = config.wounds.cellsPerStage;
  const last = config.wounds.stages.length - 1;
  char.wounds = char.wounds.map((_, index) => index < cells * last);
  assert.equal(computeWounds(char, config).stageIndex, last - 1);
  char.wounds = char.wounds.map((_, index) => index < cells * last + 1);
  const state = computeWounds(char, config);
  assert.equal(state.stageIndex, last);
  assert.equal(state.oglsh, config.wounds.stages[last].oglsh);
});

test("ранения: все ячейки зачёркнуты — последняя стадия", () => {
  const char = makeCharacter();
  char.wounds = char.wounds.map(() => true);
  const state = computeWounds(char, config);
  assert.equal(state.crossed, state.total);
  assert.equal(state.stageIndex, config.wounds.stages.length - 1);
  assert.equal(state.oglsh, config.wounds.stages[config.wounds.stages.length - 1].oglsh);
});

test("ранения: зачёркивания вне порядка не учитываются", () => {
  const char = makeCharacter();
  for (const index of [0, 1, 4]) char.wounds[index] = true;
  const state = computeWounds(char, config);
  assert.equal(state.crossed, 2);
  assert.equal(state.stageIndex, 0);
});

test("навык: предварительная сумма = характеристика + навык", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.reflexes"] = 6;
    const blades = c.skills.find((s) => s.id === skillId(c, "Клинки"));
    assert.ok(blades);
    blades.value = 7;
  });
  const blades = char.skills.find((s) => s.id === skillId(char, "Клинки"))!;
  const stats = computeStats(char, config);
  const check = computeSkillCheck(char, blades, { config, stats, stress: 0, oglsh: 0 });
  assert.equal(check.preSum, 13);
});

test("навык: значение ниже 1 даёт штраф -3", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.reflexes"] = 5;
    const blades = c.skills.find((s) => s.id === skillId(c, "Клинки"))!;
    blades.value = -2;
  });
  const blades = char.skills.find((s) => s.id === skillId(char, "Клинки"))!;
  const stats = computeStats(char, config);
  const check = computeSkillCheck(char, blades, { config, stats, stress: 0, oglsh: 0 });
  assert.equal(check.valuePenalty, config.progression.belowOnePenalty);
  assert.equal(check.preSum, 5 - 2 + config.progression.belowOnePenalty);
});

test("навык: оглушение от ранений вычитается из суммы", () => {
  const char = makeCharacter();
  const blades = char.skills.find((s) => s.id === skillId(char, "Клинки"))!;
  const stats = computeStats(char, config);
  const plain = computeSkillCheck(char, blades, { config, stats, stress: 0, oglsh: 0 });
  const wounded = computeSkillCheck(char, blades, { config, stats, stress: 0, oglsh: 3 });
  assert.equal(plain.preSum - wounded.preSum, 3);
});

test("стресс: штраф только для навыков Интеллекта, Силы воли, Харизмы", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.will"] = 5;
    c.resources.stress = 8;
  });
  const stats = computeStats(char, config);
  const willSkill = char.skills.find((s) => s.groupId === "group.will")!;
  const reflexSkill = char.skills.find((s) => s.groupId === "group.reflexes")!;
  assert.equal(computeSkillCheck(char, willSkill, { config, stats, stress: 8, oglsh: 0 }).stress, -1);
  assert.equal(computeSkillCheck(char, reflexSkill, { config, stats, stress: 8, oglsh: 0 }).stress, 0);
});

test("стресс: границы диапазонов", () => {
  assert.equal(stressPenalty(5, 5), 0);
  assert.equal(stressPenalty(6, 5), -1);
  assert.equal(stressPenalty(10, 5), -1);
  assert.equal(stressPenalty(11, 5), -2);
  assert.equal(stressPenalty(15, 5), -2);
  assert.equal(stressPenalty(16, 5), -2);
});

test("фехтование в формулах — половина с округлением вниз", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.reflexes"] = 6;
    c.skills.find((s) => s.id === skillId(c, "Клинки"))!.value = 7;
    c.skills.find((s) => s.id === "skill.fencing.1")!.value = 7;
  });
  const fencing = char.skills.find((s) => s.id === "skill.fencing.1")!;
  const stats = computeStats(char, config);
  const check = computeSkillCheck(char, fencing, { config, stats, stress: 0, oglsh: 0 });
  assert.equal(check.formulaValue, 3);
  assert.equal(check.preSum, 6 + 3);
});

test("боевое искусство в формулах — половина с округлением вниз", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.reflexes"] = 6;
    c.skills.find((s) => s.id === "skill.arts.1")!.value = 9;
  });
  const arts = char.skills.find((s) => s.id === "skill.arts.1")!;
  const stats = computeStats(char, config);
  const check = computeSkillCheck(char, arts, { config, stats, stress: 0, oglsh: 0 });
  assert.equal(check.formulaValue, 4);
  assert.equal(check.preSum, 6 + 4);
});

test("миграция: сложность и «половина в формуле» подтягиваются из конфига", () => {
  const char = makeCharacter((c) => {
    // Старое сохранение: сложность по умолчанию, у боевого искусства нет половины.
    const meditation = c.skills.find((s) => s.id === "skill.meditation")!;
    meditation.difficulty = 1;
    const arts = c.skills.find((s) => s.id === "skill.arts.1")!;
    delete arts.halfInFormula;
  });
  migrateCharacter(char, config);

  const meditationDef = config.skills.skills.find((s) => s.id === "skill.meditation")!;
  const meditation = char.skills.find((s) => s.id === "skill.meditation")!;
  assert.equal(meditation.difficulty, meditationDef.difficulty);

  const arts = char.skills.find((s) => s.id === "skill.arts.1")!;
  assert.equal(arts.halfInFormula, true);
  // Остальные навыки половину не получают.
  assert.equal(char.skills.find((s) => s.id === "skill.blades")!.halfInFormula, undefined);
});

test("миграция: сложность, выставленная игроком, не перезаписывается конфигом", () => {
  const char = makeCharacter((c) => {
    const meditation = c.skills.find((s) => s.id === "skill.meditation")!;
    meditation.difficulty = 5;
    meditation.difficultyOverride = 5;
  });
  migrateCharacter(char, config);

  // Игрок поднял сложность — конфиг её не возвращает.
  assert.equal(char.skills.find((s) => s.id === "skill.meditation")!.difficulty, 5);
  // Навык без переопределения по-прежнему берёт сложность из конфига.
  assert.equal(
    char.skills.find((s) => s.id === "skill.blades")!.difficulty,
    config.skills.skills.find((s) => s.id === "skill.blades")!.difficulty,
  );
});

test("оружие: бонус к броску = рефлексы + клинки + ½ фехтования + точность", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.reflexes"] = 6;
    c.skills.find((s) => s.id === "skill.blades")!.value = 7;
    c.skills.find((s) => s.id === "skill.fencing.1")!.value = 7;
    const sword = defaultEquipmentItem("Меч", "weapon", config);
    sword.place = "V";
    sword.weapon!.typeId = "K";
    sword.weapon!.accuracy = 3;
    c.equipment.push(sword);
  });
  const sword = char.equipment.find((item) => item.kind === "weapon")!;
  const stats = computeStats(char, config);
  const check = computeWeaponCheck(char, sword, { config, stats, stress: 0, oglsh: 0 });
  assert.equal(check.total, 6 + 7 + 3 + 3);
  assert.match(weaponHint(check), /Итого до куба: 19/);
});

test("оружие: «Фехтовальное» даёт +1 из конфига бонусов", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.reflexes"] = 5;
    c.skills.find((s) => s.id === "skill.blades")!.value = 5;
    c.skills.find((s) => s.id === "skill.fencing.1")!.value = 0;
    const sword = defaultEquipmentItem("Рапира", "weapon", config);
    sword.place = "V";
    sword.weapon!.typeId = "K";
    sword.weapon!.bonusIds = ["bonus.fencing"];
    c.equipment.push(sword);
  });
  const sword = char.equipment.find((item) => item.kind === "weapon")!;
  const stats = computeStats(char, config);
  const check = computeWeaponCheck(char, sword, { config, stats, stress: 0, oglsh: 0 });
  const fencingBonus = config.weaponBonuses.bonuses.find((b) => b.id === "bonus.fencing");
  assert.ok(fencingBonus);
  assert.equal(check.total, 5 + 5 + fencingBonus.checkBonus);
});

test("оружие: переопределение навыка и характеристики на экземпляре", () => {
  const char = makeCharacter((c) => {
    c.stats["stat.reflexes"] = 4;
    c.stats["stat.intellect"] = 9;
    c.skills.find((s) => s.id === "skill.blades")!.value = 1;
    c.skills.find((s) => s.id === "skill.bow")!.value = 3;
    const bow = defaultEquipmentItem("Лук", "weapon", config);
    bow.place = "V";
    bow.weapon!.typeId = "D";
    bow.weapon!.override = { statId: "stat.intellect", skillId: "skill.bow", fencing: false };
    c.equipment.push(bow);
  });
  const bow = char.equipment.find((item) => item.kind === "weapon")!;
  const stats = computeStats(char, config);
  const check = computeWeaponCheck(char, bow, { config, stats, stress: 0, oglsh: 0 });
  assert.equal(check.total, 12);
});

test("оружие: оглушение вычитается из бонуса к броску", () => {
  const char = makeCharacter();
  const dagger = defaultEquipmentItem("Кинжал", "weapon", config);
  dagger.place = "V";
  char.equipment.push(dagger);
  const stats = computeStats(char, config);
  const plain = computeWeaponCheck(char, dagger, { config, stats, stress: 0, oglsh: 0 });
  const wounded = computeWeaponCheck(char, dagger, { config, stats, stress: 0, oglsh: 4 });
  assert.equal(plain.total - wounded.total, 4);
});

test("судьба: сумма кубов не больше Судьбы, лишние срезаются с конца", () => {
  const char = makeCharacter((c) => {
    const r = c.resources;
    r.fate = 2;
    r.fateDice["die.black"] = 2;
    r.fateDice["die.red"] = 1;
    r.fateDiceSpent["die.black"] = 1;
  });
  const r = char.resources;
  assert.equal(fateState(r, config).canAdd, false);
  assert.equal(normalizeFateDice(r, config), true);
  assert.equal(fateDiceTotal(r, config), 2);
  assert.equal(r.fateDice["die.red"], 0);
  assert.equal(r.fateDice["die.black"], 2);
  assert.equal(fateState(r, config).left, 1);
});

test("судьба: при уменьшении значения лишние кубы обрезаются, потраченные подрезаются", () => {
  const char = makeCharacter((c) => {
    const r = c.resources;
    r.fate = 4;
    r.fateDice["die.black"] = 2;
    r.fateDice["die.gold"] = 2;
    r.fateDiceSpent["die.gold"] = 2;
  });
  const r = char.resources;
  r.fate = 1;
  normalizeFateDice(r, config);
  assert.equal(fateDiceTotal(r, config), 1);
  assert.equal(r.fateDice["die.black"], 1);
  assert.equal(r.fateDice["die.gold"], 0);
  assert.equal(r.fateDiceSpent["die.gold"], 0);
});

test("судьба: без очков нельзя объявить ни одного куба, отрицательные значения обнуляются", () => {
  const char = makeCharacter((c) => {
    c.resources.fateDice["die.blue"] = 3;
    c.resources.fateDiceSpent["die.blue"] = 5;
    c.resources.fate = -2;
  });
  const r = char.resources;
  normalizeFateDice(r, config);
  assert.equal(r.fate, 0);
  assert.equal(fateDiceTotal(r, config), 0);
  assert.equal(r.fateDiceSpent["die.blue"], 0);
  assert.equal(fateState(r, config).canAdd, false);
});

test("ранения: клик и протяжка держат строгий порядок", () => {
  const total = 50;
  // Чистая ячейка — зачёркивается она и всё до неё.
  assert.equal(woundClickCrossed(0, 3, total), 4);
  // Зачёркнутая — снимается она и всё после.
  assert.equal(woundClickCrossed(6, 2, total), 2);
  assert.equal(woundClickCrossed(6, 5, total), 5);
  // Протяжка: вправо доливает до пальца, влево откатывает.
  assert.equal(woundDragCrossed(2, 7, total), 8);
  assert.equal(woundDragCrossed(7, 2, total), 2);
  assert.equal(woundDragCrossed(0, 0, total), 1);
  // Индекс за пределами сетки зажимается.
  assert.equal(woundClickCrossed(0, total + 4, total), total);
  assert.equal(woundClickCrossed(total, total - 1, total), total - 1);
  assert.equal(woundDragCrossed(0, -3, total), 1);
});

test("ранения: состояние остаётся ведущим отрезком при любой последовательности", () => {
  const char = makeCharacter();
  const total = config.wounds.stages.length * config.wounds.cellsPerStage;
  let crossed = 0;
  for (const [from, to] of [[0, 5], [5, 2], [2, 40], [40, 12], [12, 12]]) {
    crossed = woundDragCrossed(from, to, total);
    char.wounds = Array.from({ length: total }, (_, index) => index < crossed);
    const state = computeWounds(char, config);
    assert.equal(state.crossed, crossed, "дырок в зачёркивании нет");
    assert.equal(char.wounds.filter(Boolean).length, crossed);
  }
});

test("навык-слот: старое название переносится в customName, тип восстанавливается", () => {
  const char = makeCharacter((c) => {
    const aspect = c.skills.find((skill) => skill.id === "skill.aspect.1");
    const expert = c.skills.find((skill) => skill.id === "skill.expert.1");
    assert.ok(aspect && expert);
    aspect.name = "Аспект Огня";
    delete aspect.customName;
    expert.name = "Взлом замков";
    delete expert.customName;
  });

  migrateCharacter(char, config);

  const aspect = char.skills.find((skill) => skill.id === "skill.aspect.1");
  const expert = char.skills.find((skill) => skill.id === "skill.expert.1");
  assert.ok(aspect && expert);
  assert.equal(aspect.name, "Аспект");
  assert.equal(aspect.customName, "Огня");
  assert.equal(expert.name, "Эксперт");
  assert.equal(expert.customName, "Взлом замков");
  assert.equal(skillDisplayName(aspect), "Аспект: Огня");
});

test("навык-слот: пустое название игрока не добавляется к типу", () => {
  const char = makeCharacter((c) => {
    const fencing = c.skills.find((skill) => skill.id === "skill.fencing.1");
    assert.ok(fencing);
    fencing.customName = "  ";
  });

  migrateCharacter(char, config);

  const fencing = char.skills.find((skill) => skill.id === "skill.fencing.1");
  assert.ok(fencing);
  assert.equal(fencing.name, "Фехтование");
  assert.equal(skillDisplayName(fencing), "Фехтование");
});

test("новый персонаж: все характеристики = 4", () => {
  const char = defaultCharacter("test", "Тест", config as ConfigBundle);
  for (const stat of config.stats.stats) assert.equal(char.stats[stat.id], 4, stat.id);
});

test("особые навыки: характеристика по порядку бланка", () => {
  const expected = [
    "stat.reflexes",
    "stat.charisma",
    "stat.intellect",
    "stat.intellect",
    "stat.charisma",
    "stat.mystic",
    "stat.charisma",
    "stat.craft",
    "stat.constitution",
    "stat.will",
    "stat.reflexes",
  ];
  const special = config.skills.skills.filter((def) => def.groupId === "group.special");
  assert.equal(special.length, expected.length);
  special.forEach((def, index) => assert.equal(def.statId, expected[index], def.name));
});

test("характеристика навыка: выбор игрока переопределяет конфиг", () => {
  const char = makeCharacter();
  const skill = char.skills.find((entry) => entry.id === "skill.blades");
  assert.ok(skill);
  const ctx = {
    config,
    stats: computeStats(char, config),
    stress: 0,
    oglsh: 0,
  };
  assert.equal(computeSkillCheck(char, skill, ctx).statName, "Рефлексы");

  skill.statIdOverride = "stat.will";
  assert.equal(computeSkillCheck(char, skill, ctx).statName, "Сила воли");
  // Конфиг общий для всех персонажей — он не меняется.
  const def = config.skills.skills.find((entry) => entry.id === "skill.blades");
  assert.equal(def?.statId, undefined);

  // Миграция сохраняет выбор игрока.
  migrateCharacter(char, config);
  assert.equal(skill.statIdOverride, "stat.will");
  assert.equal(computeSkillCheck(char, skill, ctx).statName, "Сила воли");

  skill.statIdOverride = null;
  assert.equal(computeSkillCheck(char, skill, ctx).statName, "—");
});

test("удача: осталось не больше, чем было, в старых сохранениях", () => {
  const char = makeCharacter((c) => {
    c.resources.luck = { max: 3, left: 7 };
  });
  migrateCharacter(char, config);
  assert.equal(char.resources.luck.left, 3);

  char.resources.luck = { max: -2, left: 1 };
  migrateCharacter(char, config);
  assert.equal(char.resources.luck.max, 0);
  assert.equal(char.resources.luck.left, 0);
});
