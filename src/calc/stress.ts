/**
 * Штраф от стресса (п.1.5.3.2): сравнение накопленного стресса с Силой Воли.
 * `СВ < С <= СВ*2` → -1, `СВ*2 < С <= СВ*3` → -2, дальше правила не описаны —
 * штраф не снимается и остаётся максимальным (-2).
 */
export function stressPenalty(stress: number, will: number): number {
  if (will <= 0) return 0;
  if (stress <= will) return 0;
  if (stress <= will * 2) return -1;
  return -2;
}

export function stressHint(stress: number, will: number): string {
  const penalty = stressPenalty(stress, will);
  const lines = [
    `Стресс ${stress}, Сила воли ${will}`,
    `СВ < С ≤ СВ×2 → −1, СВ×2 < С ≤ СВ×3 → −2`,
  ];
  if (penalty === 0) lines.push("Текущий штраф: 0");
  else lines.push(`Текущий штраф: ${penalty} (только навыки Интеллекта, Силы воли и Харизмы)`);
  return lines.join("\n");
}
