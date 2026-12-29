import type {
  Character,
  CharacterSkill,
  ConfigBundle,
  FeatureEntry,
  EquipmentItem,
  WeaponData,
  ArmorData,
} from "./types.ts";
import { CHARACTER_SCHEMA_VERSION } from "./types.ts";
import { normalizeFateDice } from "../calc/fate.ts";

/** База id навыка-слота: `skill.aspect.3` → `skill.aspect`. */
export function skillBaseId(id: string): string {
  return id.replace(/\.\d+$/, "");
}

/** Название навыка для подсказок и списков: «Аспект: Огня». */
export function skillDisplayName(skill: CharacterSkill): string {
  const custom = skill.customName?.trim();
  return custom ? `${skill.name}: ${custom}` : skill.name;
}

/**
 * Старое сохранение хранило название слота целиком в `name` («Аспект Огня»):
 * отделяем от типа то, что вписал игрок.
 */
function splitSlotName(name: string, typeName: string): string {
  const text = name.trim();
  if (text === typeName) return "";
  if (text.startsWith(typeName)) {
    const rest = text.slice(typeName.length).replace(/^[\s:—–,-]+/, "").trim();
    if (rest) return rest;
  }
  return text;
}

export function makeId(prefix: string): string {
  const rnd =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}.${Date.now().toString(36)}${rnd}`;
}

function buildSkills(config: ConfigBundle): CharacterSkill[] {
  const groups = new Map(config.skills.groups.map((g) => [g.id, g]));
  return config.skills.skills.map((def) => {
    const group = groups.get(def.groupId);
    const statId = def.statId ?? group?.statId ?? null;
    return {
      id: def.id,
      groupId: def.groupId,
      name: def.name,
      statId,
      value: 0,
      difficulty: def.difficulty ?? config.progression.defaultDifficulty,
      ...(def.parentId ? { parentId: def.parentId } : {}),
      ...(def.halfInFormula ? { halfInFormula: true } : {}),
      ...(def.slot ? { slot: true } : {}),
    };
  });
}

function buildFeatures(config: ConfigBundle): FeatureEntry[] {
  return config.features.features.map((f) => ({
    id: f.id,
    sourceId: f.id,
    name: f.name,
    description: f.description,
    bonuses: f.bonuses.map((b) => ({ ...b })),
  }));
}

export function defaultWeaponData(config: ConfigBundle): WeaponData {
  return {
    typeId: config.weaponTypes.types[0]?.id ?? "K",
    accuracy: 0,
    notice: "З",
    damages: [{ typeId: config.damageTypes.types[0]?.id ?? "Р", dice: "1d10" }],
    speed: 1,
    reliability: "Н",
    range: "Б",
    special: "",
    bonusIds: [],
    statBonuses: {},
    override: {},
  };
}

export function defaultArmorData(config: ConfigBundle): ArmorData {
  const ob: Record<string, number> = {};
  for (const zone of config.hitZones.zones) ob[zone.id] = 0;
  return { ob, notes: "", layer: 1, statBonuses: {} };
}

export function defaultEquipmentItem(
  name: string,
  kind: EquipmentItem["kind"] = "item",
  config?: ConfigBundle,
): EquipmentItem {
  const item: EquipmentItem = { id: makeId("item"), name, place: "Р", details: "", kind };
  if (kind === "weapon" && config) item.weapon = defaultWeaponData(config);
  if (kind === "armor" && config) item.armor = defaultArmorData(config);
  return item;
}

export function defaultCharacter(id: string, name: string, config: ConfigBundle): Character {
  const now = new Date().toISOString();
  const stats: Record<string, number> = {};
  for (const stat of config.stats.stats) stats[stat.id] = 4;
  const fateDice: Record<string, number> = {};
  const fateDiceSpent: Record<string, number> = {};
  for (const die of config.fateDice.dice) {
    fateDice[die.id] = 0;
    fateDiceSpent[die.id] = 0;
  }
  return {
    schemaVersion: CHARACTER_SCHEMA_VERSION,
    id,
    name,
    createdAt: now,
    updatedAt: now,
    header: { nickname: "", path: "", religion: "", age: "", race: "" },
    stats,
    skills: buildSkills(config),
    equipment: [],
    wounds: new Array<boolean>(config.wounds.stages.length * config.wounds.cellsPerStage).fill(false),
    zoneRoll: null,
    resources: {
      fate: 0,
      fateDice,
      fateDiceSpent,
      luck: { max: 0, left: 0 },
      soul: 100,
      corruption: 0,
      energy: 0,
      obm: 0,
      priest: false,
      stress: 0,
      insomnia: 0,
      exhaustion: 0,
    },
    mtt: { feature: 0, item: 0, gm: 0, override: null },
    money: { marks: 0, orts: 0, pfennigs: 0 },
    misc: ["", "", "", "", ""],
    story: { origin: "", events: [] },
    features: buildFeatures(config),
    spells: [],
    info: { level: 1, nextLevel: 0, reputation: 0, experience: 0 },
    places: [],
  };
}

/**
 * Характеристика навыка с учётом выбора игрока для текущего персонажа.
 * `statIdOverride === null` — навык без характеристики, `undefined` — значение из конфига.
 */
export function skillStatId(skill: CharacterSkill): string | null {
  if (skill.statIdOverride !== undefined) return skill.statIdOverride;
  return skill.statId;
}

/**
 * Приводит загруженного персонажа к текущей схеме и дополняет недостающие
 * навыки/кубы/ячейки из конфигов. Ничего не удаляет.
 */
export function migrateCharacter(char: Character, config: ConfigBundle): Character {
  const c = char;
  c.schemaVersion = CHARACTER_SCHEMA_VERSION;

  const knownStats = new Set(config.stats.stats.map((s) => s.id));
  c.stats = c.stats ?? {};
  for (const stat of knownStats) if (typeof c.stats[stat] !== "number") c.stats[stat] = 0;

  c.skills = Array.isArray(c.skills) ? c.skills : [];
  const groups = new Map(config.skills.groups.map((g) => [g.id, g]));
  const byId = new Map(c.skills.map((s) => [s.id, s]));
  for (const def of config.skills.skills) {
    if (byId.has(def.id)) continue;
    const group = groups.get(def.groupId);
    c.skills.push({
      id: def.id,
      groupId: def.groupId,
      name: def.name,
      statId: def.statId ?? group?.statId ?? null,
      value: 0,
      difficulty: def.difficulty ?? config.progression.defaultDifficulty,
      ...(def.parentId ? { parentId: def.parentId } : {}),
      ...(def.halfInFormula ? { halfInFormula: true } : {}),
      ...(def.slot ? { slot: true } : {}),
    });
  }

  // Характеристика по умолчанию берётся из конфига: правка `config/skills.json`
  // доезжает до старых сохранений, если игрок не выбрал свою.
  for (const def of config.skills.skills) {
    const skill = byId.get(def.id);
    if (!skill) continue;
    if (skill.statIdOverride === undefined) {
      skill.statId = def.statId ?? groups.get(def.groupId)?.statId ?? null;
    }

    // Сложность по умолчанию и «в формулах — половина» заданы таблицей:
    // правка конфига доезжает до старых сохранений, но сложность, выставленная
    // игроком в окне навыка, остаётся его.
    const difficulty = skill.difficultyOverride ?? def.difficulty ?? config.progression.defaultDifficulty;
    skill.difficulty = Math.min(9, Math.max(1, Math.round(difficulty)));
    if (def.halfInFormula) skill.halfInFormula = true;
    else delete skill.halfInFormula;
  }

  const slotIds = new Set(config.skills.skills.filter((def) => def.slot).map((def) => def.id));
  const typeNameById = new Map(config.skills.skills.map((def) => [def.id, def.name]));
  const typeNameByBase = new Map(
    config.skills.skills.map((def) => [skillBaseId(def.id), def.name] as const),
  );
  for (const skill of c.skills) {
    if (typeof skill.slot !== "boolean") skill.slot = slotIds.has(skill.id) || Boolean(skill.custom);
    if (typeof skill.custom !== "boolean") skill.custom = false;
    if (!skill.slot) continue;

    // Название игрока — отдельно от типа навыка: раньше оно подменяло тип.
    if (typeof skill.customName !== "string") skill.customName = "";
    const typeName = typeNameById.get(skill.id) ?? typeNameByBase.get(skillBaseId(skill.id));
    if (typeName && skill.name !== typeName) {
      const custom = splitSlotName(skill.name, typeName);
      if (!skill.customName.trim()) skill.customName = custom;
      skill.name = typeName;
    }
  }

  c.resources = c.resources ?? ({} as Character["resources"]);
  const r = c.resources;
  r.fateDice = r.fateDice ?? {};
  r.fateDiceSpent = r.fateDiceSpent ?? {};
  for (const die of config.fateDice.dice) {
    if (typeof r.fateDice[die.id] !== "number") r.fateDice[die.id] = 0;
    if (typeof r.fateDiceSpent[die.id] !== "number") r.fateDiceSpent[die.id] = 0;
  }
  if (typeof r.fate !== "number") r.fate = 0;
  // Сумма кубов не больше Судьбы — в том числе у старых сохранений.
  normalizeFateDice(r, config);
  r.luck = r.luck ?? { max: 0, left: 0 };
  // «Осталось» не может быть больше «было».
  r.luck.max = Math.max(0, Math.round(Number(r.luck.max) || 0));
  r.luck.left = Math.min(Math.max(0, Math.round(Number(r.luck.left) || 0)), r.luck.max);
  r.priest = Boolean(r.priest);
  for (const key of ["soul", "corruption", "energy", "obm", "stress", "insomnia", "exhaustion"] as const) {
    if (typeof r[key] !== "number") r[key] = key === "soul" ? 100 : 0;
  }

  const cells = config.wounds.stages.length * config.wounds.cellsPerStage;
  c.wounds = Array.isArray(c.wounds) ? c.wounds : [];
  while (c.wounds.length < cells) c.wounds.push(false);
  // Ранения зачёркиваются строго по порядку: оставляем только ведущий отрезок.
  c.wounds = c.wounds.slice(0, cells);
  const firstGap = c.wounds.indexOf(false);
  if (firstGap !== -1) c.wounds = c.wounds.map((value, index) => index < firstGap && value);

  c.equipment = Array.isArray(c.equipment) ? c.equipment : [];
  for (const item of c.equipment) {
    item.kind = item.kind ?? "item";
    item.place = item.place ?? "Р";
    if (item.kind === "weapon" && !item.weapon) item.weapon = defaultWeaponData(config);
    if (item.kind === "weapon" && item.weapon) {
      const weapon = item.weapon as WeaponData & { damage?: string };
      if (!Array.isArray(weapon.damages)) {
        weapon.damages = [
          {
            typeId: config.damageTypes?.types[0]?.id ?? "Р",
            dice: typeof weapon.damage === "string" && weapon.damage ? weapon.damage : "1d10",
          },
        ];
      }
      delete weapon.damage;
      weapon.bonusIds = Array.isArray(weapon.bonusIds) ? weapon.bonusIds : [];
      weapon.statBonuses = weapon.statBonuses ?? {};
      weapon.override = weapon.override ?? {};
    }
    if (item.kind === "armor" && !item.armor) item.armor = defaultArmorData(config);
  }

  c.features = Array.isArray(c.features) ? c.features : [];
  c.spells = Array.isArray(c.spells) ? c.spells : [];
  c.misc = Array.isArray(c.misc) ? c.misc : ["", "", "", "", ""];
  c.places = Array.isArray(c.places) ? c.places : [];
  c.story = c.story ?? { origin: "", events: [] };
  c.story.events = Array.isArray(c.story.events) ? c.story.events : [];
  c.mtt = c.mtt ?? { feature: 0, item: 0, gm: 0, override: null };
  c.money = c.money ?? { marks: 0, orts: 0, pfennigs: 0 };
  c.info = c.info ?? { level: 1, nextLevel: 0, reputation: 0, experience: 0 };
  c.header = c.header ?? { nickname: "", path: "", religion: "", age: "", race: "" };
  return c;
}
