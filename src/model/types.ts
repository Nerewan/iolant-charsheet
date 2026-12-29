/**
 * Типы данных плагина Charsheet.
 * Все справочные значения (таблицы) живут в config/*.json, здесь — только формы данных.
 */

/* ---------- Конфиги по умолчанию ---------- */

export interface StatDef {
  id: string;
  name: string;
  hint: string;
}

export interface StatsConfig {
  stats: StatDef[];
}

export type DerivedOp = "mul" | "div";
export type DerivedRound = "floor" | "ceil" | "round" | "none";

export interface DerivedDef {
  id: string;
  name: string;
  label: string;
  /** "stat:<id>" либо "derived:<id>" */
  source: string;
  op: DerivedOp;
  factor: number;
  round: DerivedRound;
  hint: string;
  priestAlternative?: boolean;
}

export interface DerivedConfig {
  derived: DerivedDef[];
}

export interface SkillGroupDef {
  id: string;
  name: string;
  statId: string | null;
  appliesStress: boolean;
}

export interface SkillDef {
  id: string;
  name: string;
  groupId: string;
  statId?: string | null;
  difficulty?: number;
  slot?: boolean;
  parentId?: string;
  halfInFormula?: boolean;
}

export interface SkillsConfig {
  groups: SkillGroupDef[];
  skills: SkillDef[];
}

export interface WeaponTypeDef {
  id: string;
  name: string;
  statId: string;
  skillId: string;
  fencing: boolean;
}

export interface WeaponTypesConfig {
  types: WeaponTypeDef[];
  fencingSkillIds: string[];
}

export interface DamageTypeDef {
  id: string;
  name: string;
}

export interface DamageTypesConfig {
  types: DamageTypeDef[];
  hint?: string;
}

export interface WeaponBonusDef {
  id: string;
  name: string;
  hint: string;
  checkBonus: number;
}

export interface WeaponBonusesConfig {
  bonuses: WeaponBonusDef[];
}

export interface HitZoneDef {
  id: string;
  name: string;
  from: number;
  to: number;
  coef: number;
}

export interface HitZonesConfig {
  zones: HitZoneDef[];
}

export interface WoundStageDef {
  id: string;
  name: string;
  oglsh: number;
}

export interface WoundsConfig {
  cellsPerStage: number;
  stages: WoundStageDef[];
}

export interface MttRange {
  min: number;
  max: number;
  value: number;
}

export interface MttConfig {
  constitution: MttRange[];
  level: MttRange[];
  hint?: string;
}

export interface ProgressionRow {
  maxValue: number;
  cost: number;
}

export interface SkillProgressionConfig {
  progression: ProgressionRow[];
  belowOnePenalty: number;
  defaultDifficulty: number;
  /** характеристики, навыки которых получают штраф от стресса */
  stressStatIds?: string[];
  hint?: string;
}

export interface FateDieDef {
  id: string;
  code: string;
  name: string;
  hint: string;
  color: string;
}

export interface FateDiceConfig {
  dice: FateDieDef[];
}

export interface PlaceDef {
  code: string;
  name: string;
}

export interface PlacesConfig {
  places: PlaceDef[];
  hint?: string;
}

export type FeatureBonusKind = "skill" | "stat" | "weapon" | "note";

export interface FeatureBonus {
  label: string;
  value: number;
  kind: FeatureBonusKind;
  /** id навыка/стата для kind=skill|stat */
  targetId?: string;
  /** типы оружия для kind=weapon; пусто — любое */
  weaponTypes?: string[];
}

export interface FeatureDef {
  id: string;
  name: string;
  description: string;
  bonuses: FeatureBonus[];
}

export interface FeaturesConfig {
  features: FeatureDef[];
}

export interface ConfigBundle {
  stats: StatsConfig;
  derived: DerivedConfig;
  skills: SkillsConfig;
  weaponTypes: WeaponTypesConfig;
  damageTypes: DamageTypesConfig;
  weaponBonuses: WeaponBonusesConfig;
  hitZones: HitZonesConfig;
  wounds: WoundsConfig;
  mtt: MttConfig;
  progression: SkillProgressionConfig;
  fateDice: FateDiceConfig;
  places: PlacesConfig;
  features: FeaturesConfig;
}

/* ---------- Данные персонажа ---------- */

export interface CharacterSkill {
  id: string;
  groupId: string;
  name: string;
  statId: string | null;
  value: number;
  difficulty: number;
  parentId?: string;
  halfInFormula?: boolean;
  /** навык-слот: строки можно добавлять, тип навыка задан конфигом */
  slot?: boolean;
  /** название, заданное игроком для навыка-слота («Огня», «Рапиры»); тип хранится в name */
  customName?: string;
  /** строка, созданная игроком кнопкой «+» (её можно удалить) */
  custom?: boolean;
  /** выбранная игроком характеристика: `null` — без характеристики, `undefined` — из конфига */
  statIdOverride?: string | null;
  /** сложность, заданная игроком; `undefined` — из конфига */
  difficultyOverride?: number;
}

export interface WeaponOverride {
  statId?: string | null;
  skillId?: string | null;
  fencing?: boolean | null;
  fencingSkillId?: string | null;
  extraBonus?: number;
}

export interface WeaponDamage {
  /** id типа урона из `damage-types.json` */
  typeId: string;
  /** кубы урона, например `2d10+3` */
  dice: string;
}

export interface WeaponData {
  typeId: string;
  accuracy: number;
  notice: string;
  /** отдельные кубы урона на каждый тип; не складываются между собой */
  damages: WeaponDamage[];
  speed: number;
  reliability: string;
  range: string;
  special: string;
  bonusIds: string[];
  /** бонусы к характеристикам от предмета */
  statBonuses: Record<string, number>;
  override: WeaponOverride;
}

export interface ArmorData {
  /** ОБ по зонам: id зоны -> очки брони */
  ob: Record<string, number>;
  notes: string;
  /** 1 — верхний слой */
  layer: number;
  statBonuses: Record<string, number>;
}

export type EquipmentKind = "item" | "weapon" | "armor";

export interface EquipmentItem {
  id: string;
  name: string;
  /** код места хранения: V, К, Р, П, О или пользовательский */
  place: string;
  details: string;
  kind: EquipmentKind;
  weapon?: WeaponData;
  armor?: ArmorData;
}

export interface FeatureEntry extends FeatureDef {
  /** id особенности из конфига, если это копия по умолчанию */
  sourceId?: string;
}

export interface SpellEntry {
  id: string;
  name: string;
  energy: string;
  ingredients: string;
  effect: string;
  range: string;
  duration: string;
  notes: string;
}

export interface StoryEvent {
  year: string;
  text: string;
}

export interface Resources {
  fate: number;
  /** объявленное количество кубов по типам: id куба -> количество */
  fateDice: Record<string, number>;
  /** потрачено кубов по типам */
  fateDiceSpent: Record<string, number>;
  luck: { max: number; left: number };
  soul: number;
  corruption: number;
  energy: number;
  obm: number;
  priest: boolean;
  stress: number;
  insomnia: number;
  exhaustion: number;
}

export interface MttManual {
  feature: number;
  item: number;
  gm: number;
  /** ручное переопределение итогового значения (если задано — используется оно) */
  override: number | null;
}

export interface CharacterHeader {
  nickname: string;
  path: string;
  religion: string;
  age: string;
  race: string;
}

export interface Character {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  header: CharacterHeader;
  stats: Record<string, number>;
  skills: CharacterSkill[];
  equipment: EquipmentItem[];
  /** 10 стадий × cellsPerStage ячеек, плоский массив */
  wounds: boolean[];
  zoneRoll: number | null;
  resources: Resources;
  mtt: MttManual;
  money: { marks: number; orts: number; pfennigs: number };
  misc: string[];
  story: { origin: string; events: StoryEvent[] };
  features: FeatureEntry[];
  spells: SpellEntry[];
  info: { level: number; nextLevel: number; reputation: number; experience: number };
  /** пользовательские обозначения мест хранения */
  places: string[];
}

export const CHARACTER_SCHEMA_VERSION = 1;
