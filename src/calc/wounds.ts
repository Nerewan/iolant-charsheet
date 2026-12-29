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

/** Всего ячеек ранений. */
export function woundCellCount(config: ConfigBundle): number {
  return config.wounds.stages.length * config.wounds.cellsPerStage;
}

/**
 * Клик по ячейке. Полоски заполняются строго по порядку: по чистой ячейке
 * зачёркивается она и всё до неё, по зачёркнутой — снимается она и всё после.
 */
export function woundClickCrossed(crossed: number, index: number, total: number): number {
  const safe = Math.min(Math.max(0, Math.floor(index)), Math.max(0, total - 1));
  return safe < crossed ? safe : safe + 1;
}

/**
 * Протяжка от ячейки `origin` до `index`: вправо — долить до пальца,
 * влево — откатить так, чтобы ячейка под пальцем стала первой чистой.
 */
export function woundDragCrossed(origin: number, index: number, total: number): number {
  const safe = Math.min(Math.max(0, Math.floor(index)), Math.max(0, total - 1));
  return safe >= origin ? safe + 1 : safe;
}

