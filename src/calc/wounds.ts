import type { Character, ConfigBundle, WoundStageDef } from "../model/types.ts";

export interface WoundsState {
  crossed: number;
  total: number;
  stageIndex: number;
  stage: WoundStageDef;
  oglsh: number;
}

/**
 * Стадия по числу зачёркнутых ячеек: полоска заполняется строго по порядку,
 * поэтому штраф следующей стадии включается только с первой ячейки её полоски.
 * Полностью зачёркнутая полоска ещё удерживает предыдущую стадию.
 */
export function woundStageIndex(crossed: number, config: ConfigBundle): number {
  const perStage = Math.max(1, config.wounds.cellsPerStage);
  const rawIndex = Math.ceil(crossed / perStage) - 1;
  const lastIndex = Math.max(0, config.wounds.stages.length - 1);
  return Math.min(Math.max(rawIndex, 0), lastIndex);
}

export function computeWounds(char: Character, config: ConfigBundle): WoundsState {
  const total = config.wounds.stages.length * config.wounds.cellsPerStage;
  let crossed = 0;
  for (const cell of char.wounds.slice(0, total)) {
    if (!cell) break;
    crossed += 1;
  }
  const stageIndex = woundStageIndex(crossed, config);
  const stage = config.wounds.stages[stageIndex];
  return { crossed, total, stageIndex, stage, oglsh: stage.oglsh };
}
