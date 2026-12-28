import type { Character, ConfigBundle } from "../model/types.ts";

export interface ArmorLayer {
  itemName: string;
  layer: number;
  base: number;
  applied: number;
}

export interface ZoneArmor {
  zoneId: string;
  total: number;
  layers: ArmorLayer[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * ОБ по зонам: верхний слой (layer=1) даёт полное значение, k-й слой —
 * корень k-й степени из исходного значения.
 */
export function computeArmor(char: Character, config: ConfigBundle): Record<string, ZoneArmor> {
  const result: Record<string, ZoneArmor> = {};
  const equipped = char.equipment.filter((item) => item.kind === "armor" && item.place === "V" && item.armor);

  for (const zone of config.hitZones.zones) {
    const layers = equipped
      .map((item) => ({
        itemName: item.name || "Без названия",
        layer: Math.max(1, Math.floor(item.armor?.layer ?? 1)),
        base: item.armor?.ob?.[zone.id] ?? 0,
      }))
      .filter((entry) => entry.base > 0)
      .sort((a, b) => a.layer - b.layer || a.itemName.localeCompare(b.itemName));

    const details: ArmorLayer[] = layers.map((entry, index) => {
      const k = index + 1;
      return { ...entry, applied: round2(Math.pow(entry.base, 1 / k)) };
    });
    const total = details.reduce((sum, entry) => sum + entry.applied, 0);
    result[zone.id] = { zoneId: zone.id, total: round2(total), layers: details };
  }
  return result;
}

export function armorHint(zone: ZoneArmor): string {
  if (zone.layers.length === 0) return "Броня в эту зону не надета";
  const parts = zone.layers.map((layer, index) => {
    const k = index + 1;
    const rootText = k === 1 ? `${layer.base}` : `корень ${k}-й степени из ${layer.base} = ${layer.applied}`;
    return `${k}. ${layer.itemName} (слой ${layer.layer}): ${rootText}`;
  });
  return [`ОБ = ${zone.total}`, ...parts].join("\n");
}
