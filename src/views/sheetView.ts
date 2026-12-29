import { ItemView, type WorkspaceLeaf } from "obsidian";
import type CharsheetPlugin from "../main.ts";
import type { Character, EquipmentItem, FeatureEntry } from "../model/types.ts";
import { computeStats } from "../calc/stats.ts";
import { computeWounds } from "../calc/wounds.ts";
import { el, button, iconButton, selectField } from "../ui/dom.ts";
import { PAGE_HEIGHT, PAGE_WIDTH } from "../ui/sheet.ts";
import { ArmorModal, ConfirmModal, FateModal, FeatureModal, PromptModal, WeaponModal } from "../ui/modals.ts";
import { renderSheet1 } from "./sheet1.ts";
import { renderSheet2 } from "./sheet2.ts";
import { renderSheet3, skillOptions } from "./sheet3.ts";
import { renderSheet4 } from "./sheet4.ts";
import type { SheetContext } from "./common.ts";

export const VIEW_TYPE_SHEET = "charsheet-view";

const TABS = [
  { id: 1, label: "Лист 1" },
  { id: 2, label: "Лист 2" },
  { id: 3, label: "Лист 3" },
  { id: 4, label: "Лист 4" },
];

export class SheetView extends ItemView {
  private activeTab = 1;
  private activeCharacterId: string | null = null;
  /** множитель к масштабу «по ширине»: 1 — страница целиком по ширине окна */
  private zoom = 1;
  private resizeObserver: ResizeObserver | null = null;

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
    this.render();
  }

  async onClose(): Promise<void> {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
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

  render(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass("cs-view");

    const characters = this.plugin.characters;
    const character = this.currentCharacter();

    root.append(this.renderToolbar(characters, character));

    if (!character) {
      root.append(
        el(
          "div",
          { cls: "cs-empty-state" },
          el("p", { text: "Персонажей пока нет." }),
          button("Создать персонажа", () => this.createCharacter(), "cs-btn-accent"),
        ),
      );
      return;
    }

    root.append(this.renderTabs());

    const context = this.buildContext(character);
    const sheet = this.activeTab === 2
      ? renderSheet2(context)
      : this.activeTab === 3
        ? renderSheet3(context)
        : this.activeTab === 4
          ? renderSheet4(context)
          : renderSheet1(context);

    root.append(this.renderStage(sheet));
  }

  /** Лист A4 целиком, масштабированный под ширину окна (как страница PDF). */
  private renderStage(sheet: HTMLElement): HTMLElement {
    this.resizeObserver?.disconnect();

    const scroll = el("div", { cls: "cs-scroll" });
    const stage = el("div", { cls: "cs-stage" });
    const scaler = el("div", { cls: "cs-scaler" });
    scaler.append(sheet);
    stage.append(scaler);
    scroll.append(stage);

    const apply = () => {
      const available = Math.max(240, scroll.clientWidth - 24);
      const fit = Math.min(1, available / PAGE_WIDTH);
      const scale = fit * this.zoom;
      const height = Math.max(PAGE_HEIGHT, scaler.scrollHeight);
      scaler.style.transform = `scale(${scale})`;
      stage.style.width = `${PAGE_WIDTH * scale}px`;
      stage.style.height = `${height * scale}px`;
    };

    this.resizeObserver = new ResizeObserver(apply);
    this.resizeObserver.observe(scroll);
    window.requestAnimationFrame(apply);
    return scroll;
  }

  private renderToolbar(characters: Character[], character: Character | null): HTMLElement {
    const bar = el("div", { cls: "cs-toolbar" });
    bar.append(el("div", { cls: "cs-toolbar-title", text: "Лист персонажа" }));

    if (characters.length > 0) {
      const select = selectField(
        character?.id ?? "",
        characters.map((c) => ({ value: c.id, label: c.name || "Без имени" })),
        (value) => {
          this.activeCharacterId = value;
          this.render();
        },
      );
      bar.append(select);
    }

    bar.append(
      el(
        "div",
        { cls: "cs-zoom" },
        iconButton("−", "Уменьшить лист", () => {
          this.zoom = Math.max(0.5, Math.round((this.zoom - 0.1) * 10) / 10);
          this.render();
        }),
        iconButton("+", "Увеличить лист", () => {
          this.zoom = Math.min(2, Math.round((this.zoom + 0.1) * 10) / 10);
          this.render();
        }),
        button("по ширине", () => {
          this.zoom = 1;
          this.render();
        }, "cs-btn-small"),
      ),
      button("+ персонаж", () => this.createCharacter()),
      button("Удалить", () => {
        if (!character) return;
        new ConfirmModal(this.app, "Удалить персонажа", `Удалить «${character.name}» вместе с папкой данных?`, () => {
          void this.plugin.deleteCharacter(character.id).then(() => {
            if (this.activeCharacterId === character.id) this.activeCharacterId = null;
            this.render();
          });
        }).open();
      }, "cs-btn-danger"),
    );

    return bar;
  }

  private renderTabs(): HTMLElement {
    const tabs = el("div", { cls: "cs-tabs" });
    for (const tab of TABS) {
      const node = el("button", {
        cls: ["cs-tab", this.activeTab === tab.id ? "cs-tab--active" : ""].join(" "),
        text: tab.label,
      });
      node.addEventListener("click", () => {
        this.activeTab = tab.id;
        this.render();
      });
      tabs.append(node);
    }
    return tabs;
  }

  private createCharacter(): void {
    new PromptModal(this.app, "Новый персонаж", "", (name) => {
      void this.plugin.createCharacter(name.trim() || "Без имени").then((created) => {
        this.activeCharacterId = created.id;
        this.render();
      });
    }).open();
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
