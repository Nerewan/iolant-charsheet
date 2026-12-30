import { Platform, type Component } from "obsidian";

/** Ширина полосы у бокового края экрана, откуда Obsidian открывает шторку. */
const EDGE_SWIPE_SHARE = 0.05;
/** Высота полосы у верхнего края экрана для «потянуть вниз». */
const PULL_DOWN_SHARE = 0.15;

/** Касание с указанным идентификатором среди активных. */
function touchById(touches: TouchList, identifier: number): Touch | null {
  for (let index = 0; index < touches.length; index += 1) {
    if (touches[index].identifier === identifier) return touches[index];
  }
  return null;
}

/**
 * Свайпы Obsidian на странице плагина — только от края экрана.
 *
 * Obsidian следит за касанием на контейнере воркспейса и пропускает его,
 * если над целью касания есть `data-ignore-swipe`. Поэтому касания по телу
 * страницы помечаем этим атрибутом: боковые шторки не открываются, «потянуть
 * вниз» не срабатывает. Касание в полосе у бокового края оставляем Obsidian:
 * он сам открывает шторку. Касание в верхней полосе решаем по направлению
 * первого движения: вниз — родное «потянуть вниз», в сторону — гасим,
 * чтобы шторка не открывалась вдали от края.
 */
export function attachEdgeSwipeGuard(view: Component, root: HTMLElement): void {
  if (!Platform.isMobile) return;

  /** Касание из верхней полосы, направление которого ещё не известно. */
  let undecided: number | null = null;
  let startX = 0;
  let startY = 0;
  /** Касание, движения которого не должны дойти до Obsidian. */
  let blocked: number | null = null;

  const reset = () => {
    undecided = null;
    blocked = null;
    delete root.dataset.ignoreSwipe;
  };

  view.registerDomEvent(
    root,
    "touchstart",
    (event) => {
      // Два пальца — это масштаб, а не свайп.
      if (event.touches.length > 1) return;
      const touch = event.touches[0];
      if (!touch) return;
      reset();
      const width = window.innerWidth;
      const height = window.innerHeight;
      // Полосы у боковых краёв — шторки открывает сам Obsidian.
      if (touch.clientX <= width * EDGE_SWIPE_SHARE || touch.clientX >= width * (1 - EDGE_SWIPE_SHARE)) {
        return;
      }
      if (touch.clientY <= height * PULL_DOWN_SHARE) {
        undecided = touch.identifier;
        startX = touch.clientX;
        startY = touch.clientY;
        return;
      }
      root.dataset.ignoreSwipe = "true";
    },
    { passive: true },
  );

  view.registerDomEvent(
    root,
    "touchmove",
    (event) => {
      // Решение принимаем на первом же движении — до того, как Obsidian
      // заведёт свой свайп: отменить уже начатый он не даст.
      if (undecided !== null) {
        const touch = touchById(event.touches, undecided);
        if (touch) {
          const dx = Math.abs(touch.clientX - startX);
          const dy = Math.abs(touch.clientY - startY);
          undecided = null;
          if (dx > dy) blocked = touch.identifier;
        }
      }
      if (blocked !== null) event.stopPropagation();
    },
    { passive: true },
  );

  view.registerDomEvent(root, "touchend", (event) => {
    if (event.touches.length === 0) reset();
  });
  view.registerDomEvent(root, "touchcancel", (event) => {
    if (event.touches.length === 0) reset();
  });
}
