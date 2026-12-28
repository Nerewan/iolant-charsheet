import type { Character, ConfigBundle, WoundStageDef } from "../model/types.ts";

export interface WoundsState {
  crossed: number;
  total: number;
  stageIndex: number;
  stage: WoundStageDef;
  oglsh: number;
}

export function computeWounds(char: Character, config: ConfigBundle): WoundsState {
  const total = config.wounds.stages.length * config.wounds.cellsPerStage;
  const crossed = char.wounds.reduce((sum, cell) => sum + (cell ? 1 : 0), 0);
  const rawIndex = Math.floor(crossed / Math.max(1, config.wounds.cellsPerStage));
  const stageIndex = Math.min(rawIndex, config.wounds.stages.length - 1);
  const stage = config.wounds.stages[stageIndex];
  return { crossed, total, stageIndex, stage, oglsh: stage.oglsh };
}
