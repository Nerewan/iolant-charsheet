import type { ConfigBundle, DerivedDef } from "../model/types.ts";
import type { StatTotal } from "./stats.ts";

export interface DerivedValue {
  def: DerivedDef;
  value: number;
  sourceValue: number;
}

function roundValue(value: number, mode: DerivedDef["round"]): number {
  switch (mode) {
    case "floor":
      return Math.floor(value);
    case "ceil":
      return Math.ceil(value);
    case "round":
      return Math.round(value);
    default:
      return value;
  }
}

/**
 * Считает производные значения по конфигу. Порядок важен: производная может
 * ссылаться на другую производную (`derived:...`).
 */
export function computeDerived(
  config: ConfigBundle,
  stats: Record<string, StatTotal>,
): DerivedValue[] {
  const done = new Map<string, number>();
  const result: DerivedValue[] = [];

  const resolveSource = (source: string): number => {
    if (source.startsWith("stat:")) {
      const id = source.slice("stat:".length);
      return stats[id]?.total ?? 0;
    }
    if (source.startsWith("derived:")) {
      const id = source.slice("derived:".length);
      return done.get(id) ?? 0;
    }
    return 0;
  };

  for (const def of config.derived.derived) {
    const sourceValue = resolveSource(def.source);
    const raw = def.op === "mul" ? sourceValue * def.factor : def.factor === 0 ? 0 : sourceValue / def.factor;
    const value = roundValue(raw, def.round);
    done.set(def.id, value);
    result.push({ def, value, sourceValue });
  }
  return result;
}
