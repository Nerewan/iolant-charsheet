import type {
  Character,
  CharacterSkill,
  ConfigBundle,
  EquipmentItem,
  WeaponTypeDef,
} from "../model/types.ts";
import type { StatTotal } from "./stats.ts";
import { statTotal } from "./stats.ts";
import { stressPenalty } from "./stress.ts";
import { skillDisplayName, skillStatId } from "../model/character.ts";

export interface ModPart {
  label: string;
  value: number;
}

export interface SkillCheck {
  statName: string;
  statValue: number;
  skillValue: number;
  /** значение, которое реально попадает в формулу (половина — для «Фехтования») */
  formulaValue: number;
  half: boolean;
  valuePenalty: number;
  bonuses: ModPart[];
  stress: number;
  oglsh: number;
  preSum: number;
}

export interface CalcContext {
  config: ConfigBundle;
  stats: Record<string, StatTotal>;
  stress: number;
  /** штраф от оглушения (стадия ранений) */
  oglsh: number;
}

export function skillById(char: Character, id: string | null | undefined): CharacterSkill | undefined {
  if (!id) return undefined;
  return char.skills.find((s) => s.id === id);
}

/**
 * Попадает ли навык под штраф стресса. Основной источник — список характеристик
 * из `skill-progression.json` (`stressStatIds`), если он не задан — флаг группы.
 */
export function stressApplies(config: ConfigBundle, skill: CharacterSkill, groupFlag: boolean): boolean {
  const statIds = config.progression.stressStatIds;
  if (!Array.isArray(statIds) || statIds.length === 0) return groupFlag;
  const statId = skillStatId(skill);
  return Boolean(statId && statIds.includes(statId));
}

function featureSkillBonuses(char: Character, skillId: string): ModPart[] {
  const parts: ModPart[] = [];
  for (const feature of char.features) {
    for (const bonus of feature.bonuses) {
      if (bonus.kind === "skill" && bonus.targetId === skillId && bonus.value !== 0) {
        parts.push({ label: `«${feature.name}»: ${bonus.label}`, value: bonus.value });
      }
    }
  }
  return parts;
}

/** Проверка навыка: `{Характеристика} + {Навык} [+ модификаторы] + 1d10`. */
export function computeSkillCheck(char: Character, skill: CharacterSkill, ctx: CalcContext): SkillCheck {
  const group = ctx.config.skills.groups.find((g) => g.id === skill.groupId);
  const statId = skillStatId(skill);
  const statName = statId ? (ctx.stats[statId]?.name ?? "—") : "—";
  const statValue = statTotal(ctx.stats, statId);
  const half = Boolean(skill.halfInFormula);
  const formulaValue = half ? Math.floor(skill.value / 2) : skill.value;
  const valuePenalty = skill.value < 1 ? ctx.config.progression.belowOnePenalty : 0;
  const bonuses = featureSkillBonuses(char, skill.id);
  const stress = stressApplies(ctx.config, skill, group?.appliesStress ?? false)
    ? stressPenalty(ctx.stress, statTotal(ctx.stats, "stat.will"))
    : 0;
  const bonusSum = bonuses.reduce((sum, part) => sum + part.value, 0);
  const preSum = statValue + formulaValue + valuePenalty + bonusSum + stress - ctx.oglsh;
  return {
    statName,
    statValue,
    skillValue: skill.value,
    formulaValue,
    half,
    valuePenalty,
    bonuses,
    stress,
    oglsh: ctx.oglsh,
    preSum,
  };
}

export function skillHint(check: SkillCheck): string {
  const lines = [`${check.statName} ${check.statValue} + навык ${check.skillValue}`];
  if (check.half) {
    lines.push(`В формулах берётся половина («Фехтование»): floor(${check.skillValue}/2) = ${check.formulaValue}`);
  }
  if (check.valuePenalty) lines.push(`Навык ниже 1: ${check.valuePenalty}`);
  for (const part of check.bonuses) lines.push(`${part.label}: ${part.value > 0 ? "+" : ""}${part.value}`);
  if (check.stress) lines.push(`Стресс: ${check.stress}`);
  if (check.oglsh) lines.push(`Оглушение (ранения): -${check.oglsh}`);
  lines.push(`Предварительная сумма (без куба): ${check.preSum}`);
  return lines.join("\n");
}

/** Валидация связи «навык не больше родительского» (по конфигу). */
export function skillValidation(char: Character, skill: CharacterSkill): string | null {
  if (!skill.parentId) return null;
  const parent = skillById(char, skill.parentId);
  if (!parent) return null;
  if (skill.value > parent.value) {
    return `«${skillDisplayName(skill)}» (${skill.value}) не может быть больше «${skillDisplayName(parent)}» (${parent.value})`;
  }
  return null;
}

export interface WeaponCheck {
  total: number;
  parts: ModPart[];
  typeName: string;
  skillName: string;
  fencingApplied: boolean;
}

function weaponType(config: ConfigBundle, id: string): WeaponTypeDef | undefined {
  return config.weaponTypes.types.find((type) => type.id === id);
}

function maxFencingValue(char: Character, config: ConfigBundle, overrideId?: string | null): { value: number; name: string } {
  if (overrideId) {
    const skill = skillById(char, overrideId);
    if (skill) return { value: skill.value, name: skillDisplayName(skill) };
  }
  let best = { value: 0, name: "Фехтование" };
  for (const id of config.weaponTypes.fencingSkillIds ?? []) {
    const skill = skillById(char, id);
    if (skill && skill.value > best.value) best = { value: skill.value, name: skillDisplayName(skill) };
  }
  return best;
}

/**
 * Предварительный бонус к проверке броска оружием:
 * `{Характеристика} + {Навык типа оружия} [+ ½ навыка фехтования] + {Точность} [+ бонусы оружия] [+ бонусы особенностей]`
 */
export function computeWeaponCheck(
  char: Character,
  item: EquipmentItem,
  ctx: CalcContext,
): WeaponCheck {
  const weapon = item.weapon;
  const type = weapon ? weaponType(ctx.config, weapon.typeId) : undefined;
  const override = weapon?.override ?? {};
  const statId = override.statId === null ? null : (override.statId ?? type?.statId ?? null);
  const skillId = override.skillId === null ? null : (override.skillId ?? type?.skillId ?? null);
  const skill = skillById(char, skillId);
  const fencing = override.fencing ?? type?.fencing ?? false;

  const parts: ModPart[] = [];
  const statValue = statTotal(ctx.stats, statId);
  if (statId) {
    parts.push({ label: ctx.stats[statId]?.name ?? "Характеристика", value: statValue });
  }
  if (skill) parts.push({ label: skillDisplayName(skill), value: skill.value });

  const fencingSkill = maxFencingValue(char, ctx.config, override.fencingSkillId ?? null);
  const fencingHalf = Math.floor(fencingSkill.value / 2);
  if (fencing && fencingHalf !== 0) {
    parts.push({ label: `½ ${fencingSkill.name}`, value: fencingHalf });
  }
  if (weapon && weapon.accuracy !== 0) parts.push({ label: "Точность", value: weapon.accuracy });

  for (const bonusId of weapon?.bonusIds ?? []) {
    const def = ctx.config.weaponBonuses.bonuses.find((b) => b.id === bonusId);
    if (def && def.checkBonus !== 0) parts.push({ label: def.name, value: def.checkBonus });
  }

  for (const feature of char.features) {
    for (const bonus of feature.bonuses) {
      if (bonus.kind !== "weapon" || bonus.value === 0) continue;
      const types = bonus.weaponTypes ?? [];
      if (types.length > 0 && weapon && !types.includes(weapon.typeId)) continue;
      parts.push({ label: `«${feature.name}»: ${bonus.label}`, value: bonus.value });
    }
  }

  if (override.extraBonus) parts.push({ label: "Правка вручную", value: override.extraBonus });
  if (ctx.oglsh) parts.push({ label: "Оглушение (ранения)", value: -ctx.oglsh });

  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return {
    total,
    parts,
    typeName: type?.name ?? "—",
    skillName: skill ? skillDisplayName(skill) : "—",
    fencingApplied: fencing,
  };
}

export function weaponHint(check: WeaponCheck): string {
  const lines = check.parts.map((part) => `${part.label}: ${part.value > 0 ? "+" : ""}${part.value}`);
  lines.push(`Итого до куба: ${check.total}`);
  return lines.join("\n");
}
