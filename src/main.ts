import { Notice, Plugin, type WorkspaceLeaf } from "obsidian";
import { loadConfig, BUNDLED_CONFIG } from "./config/index.ts";
import type { Character, ConfigBundle } from "./model/types.ts";
import { CharacterStore } from "./data/store.ts";
import { SheetView, VIEW_TYPE_SHEET } from "./views/sheetView.ts";
import { HomeView, VIEW_TYPE_HOME } from "./views/homeView.ts";
import { ConfirmModal, PromptModal } from "./ui/modals.ts";
import { CharsheetSettingTab, DEFAULT_SETTINGS, type CharsheetSettings } from "./settings.ts";

export default class CharsheetPlugin extends Plugin {
  settings: CharsheetSettings = { ...DEFAULT_SETTINGS };
  config: ConfigBundle = BUNDLED_CONFIG;
  characters: Character[] = [];
  store!: CharacterStore;
  pluginDir = "";

  private saveTimers = new Map<string, number>();

  async onload(): Promise<void> {
    await this.loadSettings();

    this.pluginDir =
      this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
    this.config = await loadConfig(this.app.vault.adapter, this.pluginDir);
    this.store = new CharacterStore(this.app, this.pluginDir);
    this.characters = await this.store.loadAll(this.config);

    this.registerView(VIEW_TYPE_SHEET, (leaf: WorkspaceLeaf) => new SheetView(leaf, this));
    this.registerView(VIEW_TYPE_HOME, (leaf: WorkspaceLeaf) => new HomeView(leaf, this));

    this.addRibbonIcon("scroll-text", "Лист персонажа", () => {
      void this.activateView();
    });

    this.addCommand({
      id: "open-sheet",
      name: "Открыть лист персонажа",
      callback: () => void this.activateView(),
    });

    this.addCommand({
      id: "open-home",
      name: "Открыть домашнюю страницу персонажей",
      callback: () => void this.activateHome(),
    });

    this.addCommand({
      id: "create-character",
      name: "Создать персонажа",
      callback: () => this.promptNewCharacter(),
    });

    this.addCommand({
      id: "delete-character",
      name: "Удалить открытого персонажа",
      callback: () => this.promptDeleteOpenCharacter(),
    });

    this.addSettingTab(new CharsheetSettingTab(this.app, this));
  }

  onunload(): void {
    for (const timer of this.saveTimers.values()) window.clearTimeout(timer);
    this.saveTimers.clear();
  }

  /** Открыть лист персонажа; если персонажей нет — домашнюю страницу. */
  async activateView(): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE_SHEET)[0];
    if (existing) {
      await workspace.revealLeaf(existing);
      return;
    }
    if (this.characters.length === 0) {
      await this.activateHome();
      return;
    }
    const leaf = workspace.getLeaf("tab");
    await leaf.setViewState({ type: VIEW_TYPE_SHEET, active: true });
    await workspace.revealLeaf(leaf);
  }

  /** Открыть домашнюю страницу со списком персонажей. */
  async activateHome(): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE_HOME)[0];
    if (existing) {
      if (existing.view instanceof HomeView) existing.view.render();
      await workspace.revealLeaf(existing);
      return;
    }
    const leaf = workspace.getLeaf("tab");
    await leaf.setViewState({ type: VIEW_TYPE_HOME, active: true });
    await workspace.revealLeaf(leaf);
  }

  /** Открыть лист конкретного персонажа. */
  async openCharacterSheet(id: string): Promise<void> {
    const { workspace } = this.app;
    const leaf = workspace.getLeavesOfType(VIEW_TYPE_SHEET)[0] ?? workspace.getLeaf("tab");
    if (!(leaf.view instanceof SheetView)) {
      await leaf.setViewState({ type: VIEW_TYPE_SHEET, active: true });
    }
    if (leaf.view instanceof SheetView) leaf.view.showCharacter(id);
    await workspace.revealLeaf(leaf);
  }

  /** Спросить имя и создать персонажа, сразу открыв его лист. */
  promptNewCharacter(): void {
    new PromptModal(this.app, "Новый персонаж", "", (name) => {
      void this.createCharacter(name.trim() || "Без имени").then((created) => {
        this.refreshViews();
        void this.openCharacterSheet(created.id);
      });
    }).open();
  }

  /** Удалить персонажа с активного листа (команда палитры). */
  private promptDeleteOpenCharacter(): void {
    const view = this.app.workspace.getActiveViewOfType(SheetView);
    const character = view?.openedCharacter() ?? null;
    if (!character) {
      new Notice("Хроники Иоланта: открытого листа персонажа нет");
      return;
    }
    new ConfirmModal(this.app, "Удалить персонажа", `Удалить «${character.name}» вместе с папкой данных?`, () => {
      void this.deleteCharacter(character.id).then(() => {
        this.refreshViews();
        void this.activateHome();
      });
    }).open();
  }

  async loadSettings(): Promise<void> {
    const stored = (await this.loadData()) as Partial<CharsheetSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(stored ?? {}),
      dieColors: { ...(stored?.dieColors ?? {}) },
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async reloadConfig(): Promise<void> {
    this.config = await loadConfig(this.app.vault.adapter, this.pluginDir);
    this.characters = await this.store.loadAll(this.config);
  }

  async createCharacter(name: string): Promise<Character> {
    const character = await this.store.create(name, this.config);
    this.characters.push(character);
    this.characters.sort((a, b) => a.name.localeCompare(b.name, "ru"));
    return character;
  }

  async deleteCharacter(id: string): Promise<void> {
    // Отложенное сохранение могло бы вернуть папку уже удалённого персонажа.
    const timer = this.saveTimers.get(id);
    if (timer) {
      window.clearTimeout(timer);
      this.saveTimers.delete(id);
    }
    await this.store.remove(id);
    this.characters = this.characters.filter((c) => c.id !== id);
  }

  async saveNow(character: Character): Promise<void> {
    try {
      await this.store.save(character);
    } catch (err) {
      console.error("[charsheet] не удалось сохранить персонажа", err);
      new Notice("Хроники Иоланта: не удалось сохранить персонажа");
    }
  }

  /** Сохранение с задержкой — чтобы не писать файл на каждый символ. */
  queueSave(character: Character): void {
    const existing = this.saveTimers.get(character.id);
    if (existing) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      this.saveTimers.delete(character.id);
      void this.saveNow(character);
    }, 400);
    this.saveTimers.set(character.id, timer);
  }

  flushSave(character: Character): void {
    const timer = this.saveTimers.get(character.id);
    if (timer) {
      window.clearTimeout(timer);
      this.saveTimers.delete(character.id);
    }
    void this.saveNow(character);
  }

  refreshViews(): void {
    const { workspace } = this.app;
    for (const leaf of workspace.getLeavesOfType(VIEW_TYPE_SHEET)) {
      const view = leaf.view;
      if (view instanceof SheetView) view.render();
    }
    for (const leaf of workspace.getLeavesOfType(VIEW_TYPE_HOME)) {
      const view = leaf.view;
      if (view instanceof HomeView) view.render();
    }
  }
}
