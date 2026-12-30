import { ItemView, Platform, type WorkspaceLeaf } from "obsidian";
import type CharsheetPlugin from "../main.ts";
import type { Character, EquipmentItem, FeatureEntry } from "../model/types.ts";
import { computeStats } from "../calc/stats.ts";
import { computeWounds } from "../calc/wounds.ts";
import { el, hint, button, refreshSizedFields } from "../ui/dom.ts";
import { PAGE_HEIGHT, PAGE_WIDTH, clearPopovers } from "../ui/sheet.ts";
import { attachEdgeSwipeGuard } from "../ui/swipeGuard.ts";
import { ArmorModal, FateModal, FeatureModal, WeaponModal } from "../ui/modals.ts";
import { renderCharacteristics } from "./characteristics.ts";
import { renderEquipment } from "./equipment.ts";
import { renderLore, skillOptions } from "./lore.ts";
import { renderMagic } from "./magic.ts";
import type { SheetContext } from "./common.ts";

export const VIEW_TYPE_SHEET = "charsheet-view";

/** Листы персонажа в порядке перелистывания стрелками. */
export const SHEETS = [
  { id: "characteristics", title: "Характеристики", render: renderCharacteristics },
  { id: "equipment", title: "Снаряжение", render: renderEquipment },
  { id: "lore", title: "Лор", render: renderLore },
  { id: "magic", title: "Магия", render: renderMagic },
] as const;

export type SheetId = (typeof SHEETS)[number]["id"];

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Шеврон «<» / «>» для перелистывания: одна линия в цвет плашек заголовков,
 * без тиснения и подсветки — только знак на бумаге.
 */
function navChevron(direction: "prev" | "next"): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 12 12");
  svg.setAttribute("class", "cs-nav-arrow");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const outer = direction === "prev" ? 8.4 : 3.6;
  const tip = direction === "prev" ? 3.6 : 8.4;
  const line = document.createElementNS(SVG_NS, "polyline");
  line.setAttribute("points", `${outer},2.6 ${tip},6 ${outer},9.4`);
  line.setAttribute("class", "cs-nav-arrow__ink");
  // Заливка запрещена и атрибутом, и инлайном: темы Obsidian иногда красят
  // svg целиком, и тогда незамкнутый шеврон превращается в залитый клин.
  svg.setAttribute("fill", "none");
  svg.style.fill = "none";
  line.setAttribute("fill", "none");
  line.style.fill = "none";
  svg.append(line);
  return svg;
}

function touchDistance(touches: TouchList): number {
  const [a, b] = [touches[0], touches[1]];
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function touchMidpoint(touches: TouchList): { x: number; y: number } {
  const [a, b] = [touches[0], touches[1]];
  return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
}

export class SheetView extends ItemView {
  private activeSheet: SheetId = "characteristics";
  private activeCharacterId: string | null = null;
  /** множитель к масштабу «по ширине»: 1 — страница целиком по ширине окна */
  private zoom = 1;
  /** текущий масштаб страницы в пикселях: подгонка по ширине × zoom */
  private scale = 1;
  private resizeObserver: ResizeObserver | null = null;
  private scrollEl: HTMLElement | null = null;
  private stageEl: HTMLElement | null = null;
  private applyLayout: (() => void) | null = null;
  /** какой лист и персонаж показаны: перерисовка того же вида сохраняет позицию взгляда */
  private renderedKey = "";

  /** Позиция взгляда и активное поле — чтобы перерисовка не сбрасывала их. */
  private pendingView: {
    top: number;
    left: number;
    path: number[] | null;
    start: number | null;
    end: number | null;
  } | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: CharsheetPlugin,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_SHEET;
  }

  getDisplayText(): string {
    return "Лист персонажа";
  }

  getIcon(): string {
    return "scroll-text";
  }

  async onOpen(): Promise<void> {
    attachEdgeSwipeGuard(this, this.contentEl);
    this.render();
  }

  async onClose(): Promise<void> {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    clearPopovers();
    this.contentEl.empty();
  }

  private currentCharacter(): Character | null {
    const characters = this.plugin.characters;
    if (this.activeCharacterId) {
      const found = characters.find((c) => c.id === this.activeCharacterId);
      if (found) return found;
    }
    const first = characters[0] ?? null;
    this.activeCharacterId = first?.id ?? null;
    return first;
  }

  /** Показать лист другого персонажа (с домашней страницы или из команды). */
  showCharacter(id: string): void {
    this.activeCharacterId = id;
    this.pendingView = null;
    this.render();
  }

  /** Персонаж, открытый на этом листе, — для команд плагина. */
  openedCharacter(): Character | null {
    if (!this.activeCharacterId) return null;
    return this.plugin.characters.find((c) => c.id === this.activeCharacterId) ?? null;
  }

  render(): void {
    const root = this.contentEl;
    const character = this.currentCharacter();

    // Мини-окна живут поверх листа, поэтому перерисовку не переживают.
    clearPopovers();

    // Позицию взгляда сохраняем только при перерисовке того же листа:
    // смена листа или персонажа начинается с начала страницы.
    const key = `${this.activeSheet}|${this.activeCharacterId ?? ""}`;
    this.pendingView = key === this.renderedKey ? this.captureView() : null;
    this.renderedKey = key;

    root.empty();
    root.addClass("cs-view");

    if (!character) {
      root.append(this.renderEmptyState());
      return;
    }

    const context = this.buildContext(character);
    const sheet = (SHEETS.find((item) => item.id === this.activeSheet) ?? SHEETS[0]).render(context);
    const scroll = this.renderStage(sheet);
    root.append(scroll);
    refreshSizedFields(scroll);
    // После загрузки шрифта ширина текста меняется — поля по содержимому считаем ещё раз.
    void document.fonts?.ready.then(() => {
      if (scroll.isConnected) refreshSizedFields(scroll);
    });
  }

  /** Что показать, когда персонажей ещё нет. */
  private renderEmptyState(): HTMLElement {
    return el(
      "div",
      { cls: "cs-empty-state" },
      el("p", { text: "Персонажей пока нет." }),
      button("Создать персонажа", () => this.plugin.promptNewCharacter(), "cs-btn-accent"),
      button("Домашняя страница", () => void this.plugin.activateHome()),
    );
  }

  /* ---------- Перелистывание ---------- */

  private neighbourSheet(direction: "prev" | "next"): (typeof SHEETS)[number] {
    const index = SHEETS.findIndex((item) => item.id === this.activeSheet);
    const shift = direction === "prev" ? -1 : 1;
    return SHEETS[(index + shift + SHEETS.length) % SHEETS.length];
  }

  private renderNav(direction: "prev" | "next"): HTMLButtonElement {
    const target = this.neighbourSheet(direction);
    const title = `${direction === "prev" ? "Предыдущий" : "Следующий"} лист: ${target.title}`;
    const nav = el("button", {
      cls: `cs-nav cs-nav--${direction}`,
      attr: { type: "button", "aria-label": title },
      on: {
        click: () => {
          this.activeSheet = target.id;
          this.render();
        },
      },
    });
    nav.append(navChevron(direction));
    return hint(nav, title);
  }

  /* ---------- Отображение страницы ---------- */

  /** Путь от корня вкладки к узлу — по нему поле находится после перерисовки. */
  private nodePath(root: HTMLElement, node: Node): number[] | null {
    const path: number[] = [];
    let current: Node | null = node;
    while (current && current !== root) {
      const parent: Node | null = current.parentNode;
      if (!parent) return null;
      path.unshift(Array.prototype.indexOf.call(parent.childNodes, current) as number);
      current = parent;
    }
    return current === root ? path : null;
  }

  private nodeByPath(root: HTMLElement, path: number[]): Node | null {
    let current: Node | null = root;
    for (const index of path) {
      current = current?.childNodes[index] ?? null;
      if (!current) return null;
    }
    return current;
  }

  /** Смещение каретки в простом поле (contenteditable): считаем символы до неё. */
  private caretOffset(node: HTMLElement): { start: number; end: number } | null {
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    if (!node.contains(selection.anchorNode) || !node.contains(selection.focusNode)) return null;
    const before = (container: Node | null, offset: number): number => {
      if (!container) return 0;
      const range = document.createRange();
      range.selectNodeContents(node);
      range.setEnd(container, offset);
      return range.toString().length;
    };
    return {
      start: before(selection.anchorNode, selection.anchorOffset),
      end: before(selection.focusNode, selection.focusOffset),
    };
  }

  /** Ставит каретку в простом поле на сохранённое место. */
  private restoreCaret(node: HTMLElement, start: number, end: number): void {
    const pointAt = (offset: number): { node: Node; offset: number } => {
      let remaining = Math.max(0, offset);
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let last: Text | null = null;
      for (let current = walker.nextNode(); current; current = walker.nextNode()) {
        const text = current as Text;
        if (remaining <= text.data.length) return { node: text, offset: remaining };
        remaining -= text.data.length;
        last = text;
      }
      return last ? { node: last, offset: last.data.length } : { node, offset: 0 };
    };
    const from = pointAt(start);
    const to = pointAt(Math.max(start, end));
    const range = document.createRange();
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
    const selection = document.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  private captureView(): {
    top: number;
    left: number;
    path: number[] | null;
    start: number | null;
    end: number | null;
  } {
    const scroll = this.contentEl.querySelector<HTMLElement>(".cs-scroll");
    const active = document.activeElement;
    let path: number[] | null = null;
    let start: number | null = null;
    let end: number | null = null;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
      path = this.nodePath(this.contentEl, active);
      if (path) {
        start = active.selectionStart;
        end = active.selectionEnd;
      }
    } else if (active instanceof HTMLElement && active.isContentEditable) {
      path = this.nodePath(this.contentEl, active);
      const caret = path ? this.caretOffset(active) : null;
      if (caret) {
        start = caret.start;
        end = caret.end;
      }
    }
    return { top: scroll?.scrollTop ?? 0, left: scroll?.scrollLeft ?? 0, path, start, end };
  }

  /** Лист A4 целиком, масштабированный под ширину окна (как страница PDF). */
  private renderStage(sheet: HTMLElement): HTMLElement {
    this.resizeObserver?.disconnect();

    const scroll = el("div", { cls: "cs-scroll" });
    const stage = el("div", { cls: "cs-stage" });
    const scaler = el("div", { cls: "cs-scaler" });
    // Кнопки перелистывания — внутри масштабируемого слоя: они живут в полях
    // бумаги и на любом масштабе выглядят одинаково относительно листа.
    scaler.append(sheet, this.renderNav("prev"), this.renderNav("next"));
    stage.append(scaler);
    scroll.append(stage);

    let lastClientWidth = -1;

    const apply = (force = false) => {
      const clientWidth = scroll.clientWidth;
      // На телефоне клавиатура меняет только высоту окна, а масштаб и размеры
      // страницы зависят от ширины. Пересчёт при появлении клавиатуры
      // перерисовывал масштабируемый слой, и Android WebView заливал его чёрным.
      if (!force && Platform.isMobile && clientWidth === lastClientWidth) return;
      lastClientWidth = clientWidth;
      const styles = window.getComputedStyle(scroll);
      const padding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
      const available = Math.max(240, clientWidth - padding);
      const fit = Math.min(1, available / PAGE_WIDTH);
      const scale = fit * this.zoom;
      const height = Math.max(PAGE_HEIGHT, scaler.scrollHeight);
      this.scale = scale;
      const transform = `scale(${scale})`;
      const stageWidth = `${PAGE_WIDTH * scale}px`;
      const stageHeight = `${height * scale}px`;
      // Пишем только изменившиеся значения: лишняя запись того же стиля
      // тоже помечает слой грязным и заставляет WebView его перерисовывать.
      if (scaler.style.transform !== transform) scaler.style.transform = transform;
      if (stage.style.width !== stageWidth) stage.style.width = stageWidth;
      if (stage.style.height !== stageHeight) stage.style.height = stageHeight;
    };

    this.scrollEl = scroll;
    this.stageEl = stage;
    this.applyLayout = () => apply(true);
    this.attachZoom(scroll);
    this.attachPan(scroll);

    this.resizeObserver = new ResizeObserver(() => apply());
    this.resizeObserver.observe(scroll);

    const view = this.pendingView;
    this.pendingView = null;
    // Высоту страницы задаёт apply(), поэтому позицию взгляда возвращаем после неё.
    window.requestAnimationFrame(() => {
      apply();
      if (!view) return;
      scroll.scrollTop = view.top;
      scroll.scrollLeft = view.left;
      if (!view.path) return;
      const node = this.nodeByPath(this.contentEl, view.path);
      if (node instanceof HTMLElement && node.isContentEditable) {
        node.focus({ preventScroll: true });
        if (view.start !== null) {
          try {
            this.restoreCaret(node, view.start, view.end ?? view.start);
          } catch {
            // поле перерисовано без текста — фокуса достаточно
          }
        }
        return;
      }
      if (!(node instanceof HTMLInputElement) && !(node instanceof HTMLTextAreaElement)) return;
      node.focus({ preventScroll: true });
      if (view.start !== null && view.end !== null) {
        try {
          node.setSelectionRange(view.start, view.end);
        } catch {
          // у type=number выделение не выставляется — фокуса достаточно
        }
      }
    });
    return scroll;
  }

  /** Масштаб: Ctrl+колесо на ПК и два пальца на мобильных. */
  private attachZoom(scroll: HTMLElement): void {
    scroll.addEventListener(
      "wheel",
      (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        event.stopPropagation();
        this.zoomBy(Math.exp(-event.deltaY * 0.002), { x: event.clientX, y: event.clientY });
      },
      { passive: false },
    );

    let pinchDistance = 0;
    scroll.addEventListener(
      "touchstart",
      (event) => {
        pinchDistance = event.touches.length === 2 ? touchDistance(event.touches) : 0;
      },
      { passive: true },
    );
    scroll.addEventListener(
      "touchmove",
      (event) => {
        if (event.touches.length !== 2) return;
        event.preventDefault();
        const distance = touchDistance(event.touches);
        if (pinchDistance > 0) {
          this.zoomBy(distance / pinchDistance, touchMidpoint(event.touches));
        }
        pinchDistance = distance;
      },
      { passive: false },
    );
    scroll.addEventListener("touchend", (event) => {
      if (event.touches.length < 2) pinchDistance = 0;
    });
  }

  /**
   * Захват листа левой кнопкой мыши: удержание ЛКМ и перетаскивание.
   * Поля, кнопки и клетки ранений остаются за своими обработчиками;
   * встроенную автопрокрутку Chromium (средняя кнопка) гасим — она не нужна.
   */
  private attachPan(scroll: HTMLElement): void {
    // Нажатия по этим узлам — не сдвиг листа: поля ввода, кнопки, ранения.
    const noPan = "input, textarea, select, button, a, label, [contenteditable], .cs-wound-cell, .cs-wounds-panel";

    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;
    let dragged = false;

    const stop = () => {
      if (pointerId === null) return;
      if (scroll.hasPointerCapture(pointerId)) scroll.releasePointerCapture(pointerId);
      pointerId = null;
      scroll.removeClass("cs-scroll--panning");
      if (!dragged) return;
      dragged = false;
      // Клик, которым закончился сдвиг, не должен открывать окна под курсором.
      const swallow = (event: MouseEvent) => {
        event.stopPropagation();
        event.preventDefault();
      };
      const doc = scroll.ownerDocument;
      doc.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => doc.removeEventListener("click", swallow, true), 0);
    };

    scroll.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.pointerType === "touch") return;
      if (!(event.target instanceof Element) || event.target.closest(noPan)) return;
      // Полосу прокрутки не перехватываем: у неё своё поведение браузера.
      const box = scroll.getBoundingClientRect();
      if (event.clientX - box.left >= scroll.clientWidth || event.clientY - box.top >= scroll.clientHeight) {
        return;
      }
      // Выделение текста и перетаскивание картинок на бумаге отменяем.
      event.preventDefault();
      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      startLeft = scroll.scrollLeft;
      startTop = scroll.scrollTop;
      dragged = false;
    });
    // Автопрокрутка Chromium включается по mousedown, а auxclick на средней
    // кнопке ещё и вставляет буфер обмена — на листе обе не нужны.
    scroll.addEventListener("mousedown", (event) => {
      if (event.button === 1) event.preventDefault();
    });
    scroll.addEventListener("auxclick", (event) => {
      if (event.button === 1) event.preventDefault();
    });
    scroll.addEventListener("pointermove", (event) => {
      if (pointerId === null || event.pointerId !== pointerId) return;
      // Кнопку отпустили вне листа — сдвиг закончился, клик не перехватываем.
      if (event.buttons === 0) {
        stop();
        return;
      }
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (!dragged) {
        // Порог: короткое нажатие остаётся кликом по квадрату или названию.
        if (Math.hypot(dx, dy) < 4) return;
        dragged = true;
        scroll.addClass("cs-scroll--panning");
        scroll.setPointerCapture?.(event.pointerId);
      }
      event.preventDefault();
      scroll.scrollLeft = startLeft - dx;
      scroll.scrollTop = startTop - dy;
    });
    scroll.addEventListener("pointerup", stop);
    scroll.addEventListener("pointercancel", stop);
    scroll.addEventListener("lostpointercapture", stop);
  }

  /** Изменить масштаб так, чтобы точка под курсором (пальцами) осталась на месте. */
  private zoomBy(factor: number, anchor: { x: number; y: number }): void {
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(this.zoom * factor * 100) / 100));
    const scroll = this.scrollEl;
    const stage = this.stageEl;
    if (!scroll || !stage || !this.applyLayout || zoom === this.zoom) return;

    const before = this.scale;
    const start = stage.getBoundingClientRect();
    // Координаты курсора в системе страницы — до изменения масштаба.
    const pageX = (anchor.x - start.left) / before;
    const pageY = (anchor.y - start.top) / before;

    this.zoom = zoom;
    this.applyLayout();

    const after = this.scale;
    const moved = stage.getBoundingClientRect();
    scroll.scrollLeft += moved.left + pageX * after - anchor.x;
    scroll.scrollTop += moved.top + pageY * after - anchor.y;
  }

  private buildContext(character: Character): SheetContext {
    const config = this.plugin.config;
    const stats = computeStats(character, config);
    const wounds = computeWounds(character, config);

    const save = () => this.plugin.queueSave(character);
    const commit = () => {
      this.plugin.flushSave(character);
      this.render();
    };

    return {
      app: this.app,
      plugin: this.plugin,
      character,
      config,
      stats,
      oglsh: wounds.oglsh,
      save,
      commit,
      openFeature: (feature: FeatureEntry, index: number) => {
        new FeatureModal(this.app, config, skillOptions(character), feature, (updated) => {
          character.features[index] = updated;
          commit();
        }).open();
      },
      openWeapon: (item: EquipmentItem) => {
        new WeaponModal(this.app, config, item, character, commit).open();
      },
      openArmor: (item: EquipmentItem) => {
        new ArmorModal(this.app, config, item, commit).open();
      },
      openFate: () => {
        new FateModal(this.app, config, character, () => {
          this.plugin.flushSave(character);
          this.render();
        }).open();
      },
    };
  }
}
