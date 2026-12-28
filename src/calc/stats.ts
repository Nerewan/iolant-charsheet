import type { Character, ConfigBundle, StatDef } from "../model/types.ts";

export interface BonusSource {
  label: string;
  value: number;
}

export interface StatTotal extends StatDef {
  base: number;
  bonus: number;
  total: number;
  sources: BonusSource[];
}

/** Сумма бонусов к характеристикам от особенностей и надетых предметов. */
export function statBonusSources(char: Character, statId: string): BonusSource[] {
  const sources: BonusSource[] = [];
  for (const feature of char.features) {
    for (const bonus of feature.bonuses) {
      if (bonus.kind === "stat" && bonus.targetId === statId && bonus.value !== 0) {
        sources.push({ label: `Особенность «${feature.name}»: ${bonus.label}`, value: bonus.value });
      }
    }
  }
  for (const item of char.equipment) {
    if (item.place !== "V") continue;
    const map = item.kind === "weapon" ? item.weapon?.statBonuses : item.kind === "armor" ? item.armor?.statBonuses : undefined;
    const value = map?.[statId];
    if (value) sources.push({ label: `Предмет «${item.name}»`, value });
  }
  return sources;
}

export function computeStats(char: Character, config: ConfigBundle): Record<string, StatTotal> {
  const result: Record<string, StatTotal> = {};
  for (const def of config.stats.stats) {
    const base = char.stats[def.id] ?? 0;
    const sources = statBonusSources(char, def.id);
    const bonus = sources.reduce((sum, s) => sum + s.value, 0);
    result[def.id] = { ...def, base, bonus, total: base + bonus, sources };
  }
  return result;
}

export function statTotal(stats: Record<string, StatTotal>, statId: string | null | undefined): number {
  if (!statId) return 0;
  return stats[statId]?.total ?? 0;
}
