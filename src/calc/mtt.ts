import type { Character, ConfigBundle, MttRange } from "../model/types.ts";
import type { StatTotal } from "./stats.ts";

export interface MttResult {
  cons: number;
  level: number;
  feature: number;
  item: number;
  gm: number;
  override: number | null;
  total: number;
}

export function rangeValue(ranges: MttRange[], value: number): number {
  for (const range of ranges) {
    if (value >= range.min && value <= range.max) return range.value;
  }
  return 0;
}

export function computeMtt(
  char: Character,
  config: ConfigBundle,
  stats: Record<string, StatTotal>,
): MttResult {
  const constitution = stats["stat.constitution"]?.total ?? 0;
  const cons = rangeValue(config.mtt.constitution, constitution);
  const level = rangeValue(config.mtt.level, char.info.level);
  const { feature, item, gm, override } = char.mtt;
  const total =
    typeof override === "number" ? override : cons + level + feature + item + gm;
  return { cons, level, feature, item, gm, override: override ?? null, total };
}
