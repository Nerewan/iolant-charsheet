import { ItemView, type WorkspaceLeaf } from "obsidian";
import type CharsheetPlugin from "../main.ts";
import { button, el } from "../ui/dom.ts";
import { ConfirmModal } from "../ui/modals.ts";
import { attachEdgeSwipeGuard } from "../ui/swipeGuard.ts";

export const VIEW_TYPE_HOME = "charsheet-home";

/** Домашняя страница: список персонажей с добавлением, открытием и удалением. */
export class HomeView extends ItemView {
  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: CharsheetPlugin,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_HOME;
  }

  getDisplayText(): string {
    return "Персонажи";
  }

  getIcon(): string {
    return "users";
  }

  async onOpen(): Promise<void> {
    attachEdgeSwipeGuard(this, this.contentEl);
    this.render();
  }

  async onClose(): Promise<void> {
    this.contentEl.empty();
  }

  render(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass("cs-home");

    root.append(
      el(
        "div",
        { cls: "cs-home-head" },
        el("h2", { cls: "cs-home-title", text: "Персонажи" }),
        button("Новый персонаж", () => this.plugin.promptNewCharacter(), "cs-btn-accent"),
      ),
    );

    const characters = this.plugin.characters;
    if (characters.length === 0) {
      root.append(
        el("p", {
          cls: "cs-home-empty",
          text: "Пока ни одного персонажа. Создайте первого кнопкой «Новый персонаж».",
        }),
      );
      return;
    }

    const list = el("div", { cls: "cs-home-list" });
    for (const character of characters) {
      const name = character.name || "Без имени";
      list.append(
        el(
          "div",
          { cls: "cs-home-item" },
          el("span", { cls: "cs-home-name", text: name }),
          button("Открыть", () => void this.plugin.openCharacterSheet(character.id)),
          button("Удалить", () => this.confirmDelete(character.id, name), "cs-btn-danger"),
        ),
      );
    }
    root.append(list);
  }

  private confirmDelete(id: string, name: string): void {
    new ConfirmModal(this.app, "Удалить персонажа", `Удалить «${name}» вместе с папкой данных?`, () => {
      void this.plugin.deleteCharacter(id).then(() => this.plugin.refreshViews());
    }).open();
  }
}
