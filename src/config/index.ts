import type { DataAdapter } from "obsidian";
import type {
  ConfigBundle,
  DamageTypesConfig,
  DerivedConfig,
  FateDiceConfig,
  FeaturesConfig,
  HitZonesConfig,
  MttConfig,
  PlacesConfig,
  SkillProgressionConfig,
  SkillsConfig,
  StatsConfig,
  WeaponBonusesConfig,
  WeaponTypesConfig,
  WoundsConfig,
} from "../model/types.ts";

import statsBundled from "../../config/stats.json" with { type: "json" };
import derivedBundled from "../../config/derived.json" with { type: "json" };
import skillsBundled from "../../config/skills.json" with { type: "json" };
import weaponTypesBundled from "../../config/weapon-types.json" with { type: "json" };
import damageTypesBundled from "../../config/damage-types.json" with { type: "json" };
import weaponBonusesBundled from "../../config/weapon-bonuses.json" with { type: "json" };
import hitZonesBundled from "../../config/hit-zones.json" with { type: "json" };
import woundsBundled from "../../config/wounds.json" with { type: "json" };
import mttBundled from "../../config/mtt.json" with { type: "json" };
import progressionBundled from "../../config/skill-progression.json" with { type: "json" };
import fateDiceBundled from "../../config/fate-dice.json" with { type: "json" };
import placesBundled from "../../config/places.json" with { type: "json" };
import featuresBundled from "../../config/features.json" with { type: "json" };

/** Конфиги, встроенные в бандл — используются, если файл конфига отсутствует или повреждён. */
export const BUNDLED_CONFIG: ConfigBundle = {
  stats: statsBundled as unknown as StatsConfig,
  derived: derivedBundled as unknown as DerivedConfig,
  skills: skillsBundled as unknown as SkillsConfig,
  weaponTypes: weaponTypesBundled as unknown as WeaponTypesConfig,
  damageTypes: damageTypesBundled as unknown as DamageTypesConfig,
  weaponBonuses: weaponBonusesBundled as unknown as WeaponBonusesConfig,
  hitZones: hitZonesBundled as unknown as HitZonesConfig,
  wounds: woundsBundled as unknown as WoundsConfig,
  mtt: mttBundled as unknown as MttConfig,
  progression: progressionBundled as unknown as SkillProgressionConfig,
  fateDice: fateDiceBundled as unknown as FateDiceConfig,
  places: placesBundled as unknown as PlacesConfig,
  features: featuresBundled as unknown as FeaturesConfig,
};

type ConfigKey = keyof ConfigBundle;

const FILE_NAMES: Record<ConfigKey, string> = {
  stats: "stats.json",
  derived: "derived.json",
  skills: "skills.json",
  weaponTypes: "weapon-types.json",
  damageTypes: "damage-types.json",
  weaponBonuses: "weapon-bonuses.json",
  hitZones: "hit-zones.json",
  wounds: "wounds.json",
  mtt: "mtt.json",
  progression: "skill-progression.json",
  fateDice: "fate-dice.json",
  places: "places.json",
  features: "features.json",
};

/** Проверка «конфиг похож на себя»: должен быть объектом с хотя бы одним ключом. */
function looksValid(key: ConfigKey, value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;
  switch (key) {
    case "stats":
      return Array.isArray(obj.stats) && obj.stats.length > 0;
    case "derived":
      return Array.isArray(obj.derived);
    case "skills":
      return Array.isArray(obj.skills) && Array.isArray(obj.groups);
    case "weaponTypes":
      return Array.isArray(obj.types);
    case "damageTypes":
      return Array.isArray(obj.types);
    case "weaponBonuses":
      return Array.isArray(obj.bonuses);
    case "hitZones":
      return Array.isArray(obj.zones);
    case "wounds":
      return Array.isArray(obj.stages) && typeof obj.cellsPerStage === "number";
    case "mtt":
      return Array.isArray(obj.constitution) && Array.isArray(obj.level);
    case "progression":
      return Array.isArray(obj.progression);
    case "fateDice":
      return Array.isArray(obj.dice);
    case "places":
      return Array.isArray(obj.places);
    case "features":
      return Array.isArray(obj.features);
    default:
      return false;
  }
}

async function readOverrides(
  adapter: DataAdapter,
  configDir: string,
): Promise<Partial<ConfigBundle>> {
  const result: Partial<ConfigBundle> = {};
  for (const key of Object.keys(FILE_NAMES) as ConfigKey[]) {
    const path = `${configDir}/${FILE_NAMES[key]}`;
    try {
      if (!(await adapter.exists(path))) continue;
      const raw = await adapter.read(path);
      const parsed: unknown = JSON.parse(raw);
      if (!looksValid(key, parsed)) {
        console.warn(`[charsheet] конфиг ${path} не похож на корректный, используется встроенный`);
        continue;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (result as any)[key] = parsed;
    } catch (err) {
      console.warn(`[charsheet] не удалось прочитать ${path}`, err);
    }
  }
  return result;
}

/**
 * Возвращает конфигурацию: файлы из `<плагин>/config` перекрывают встроенные значения бандла.
 * @param pluginDir путь плагина внутри хранилища (`manifest.dir`)
 */
export async function loadConfig(
  adapter: DataAdapter,
  pluginDir: string,
): Promise<ConfigBundle> {
  const overrides = await readOverrides(adapter, `${pluginDir}/config`);
  return { ...BUNDLED_CONFIG, ...overrides };
}
