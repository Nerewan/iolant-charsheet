import type { ConfigBundle, Resources } from "../model/types.ts";

/**
 * Судьба и кубы. Сумма объявленных кубов не может превышать значение Судьбы:
 * на каждое очко Судьбы приходится не больше одного куба любого цвета.
 */

export interface FateDiceState {
  /** сколько кубов объявлено (всех типов) */
  total: number;
  /** доступный лимит — значение Судьбы */
  limit: number;
  /** сколько кубов ещё не потрачено */
  left: number;
  /** можно ли добавить ещё один куб */
  canAdd: boolean;
}

const whole = (value: number): number => (Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);

/** Лимит кубов: значение Судьбы (не меньше нуля). */
export function fateLimit(resources: Resources): number {
  return whole(resources.fate);
}

/** Сколько кубов объявлено по всем типам. */
export function fateDiceTotal(resources: Resources, config: ConfigBundle): number {
  return config.fateDice.dice.reduce((sum, die) => sum + whole(resources.fateDice[die.id] ?? 0), 0);
}

/** Сколько кубов ещё не потрачено. */
export function fateDiceLeft(resources: Resources, config: ConfigBundle): number {
  return config.fateDice.dice.reduce(
    (sum, die) => sum + Math.max(0, whole(resources.fateDice[die.id] ?? 0) - whole(resources.fateDiceSpent[die.id] ?? 0)),
    0,
  );
}

export function fateState(resources: Resources, config: ConfigBundle): FateDiceState {
  const total = fateDiceTotal(resources, config);
  return {
    total,
    limit: fateLimit(resources),
    left: fateDiceLeft(resources, config),
    canAdd: total < fateLimit(resources),
  };
}

/**
 * Приводит счётчики к инварианту: целые неотрицательные числа,
 * сумма кубов не больше Судьбы, потрачено не больше объявленного.
 * Лишние кубы срезаются с конца списка типов. Возвращает true, если что-то исправлено.
 */
export function normalizeFateDice(resources: Resources, config: ConfigBundle): boolean {
  let changed = false;
  const before = JSON.stringify([resources.fate, resources.fateDice, resources.fateDiceSpent]);

  resources.fate = whole(resources.fate);
  resources.fateDice = resources.fateDice ?? {};
  resources.fateDiceSpent = resources.fateDiceSpent ?? {};

  const dice = config.fateDice.dice;
  for (const die of dice) {
    resources.fateDice[die.id] = whole(resources.fateDice[die.id] ?? 0);
    resources.fateDiceSpent[die.id] = whole(resources.fateDiceSpent[die.id] ?? 0);
  }

  let excess = fateDiceTotal(resources, config) - fateLimit(resources);
  for (let index = dice.length - 1; index >= 0 && excess > 0; index -= 1) {
    const id = dice[index].id;
    const cut = Math.min(excess, resources.fateDice[id]);
    resources.fateDice[id] -= cut;
    excess -= cut;
  }

  for (const die of dice) {
    const total = resources.fateDice[die.id];
    if (resources.fateDiceSpent[die.id] > total) resources.fateDiceSpent[die.id] = total;
  }

  const after = JSON.stringify([resources.fate, resources.fateDice, resources.fateDiceSpent]);
  return changed || before !== after;
}
