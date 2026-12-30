import { type App, PluginSettingTab, Setting } from "obsidian";
import type CharsheetPlugin from "./main.ts";
import { el, hint } from "./ui/dom.ts";

export interface CharsheetSettings {
  /** сколько колонок особенностей на листе «Лор» */
  featuresColumns: 1 | 2;
  /** цветовые коды кубов судьбы: id куба -> цвет */
  dieColors: Record<string, string>;
}

export const DEFAULT_SETTINGS: CharsheetSettings = {
  featuresColumns: 2,
  dieColors: {},
};

export class CharsheetSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: CharsheetPlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Хроники Иоланта" });
    containerEl.createEl("p", {
      cls: "cs-muted",
      text: "Данные персонажей и конфиги лежат в папке плагина. Дефолтные значения: config/*.json, персонажи: data/characters/<id>/.",
    });

    new Setting(containerEl)
      .setName("Колонки особенностей")
      .setDesc("Сколько колонок выводить на листе «Лор» в разделе «Дополнительно»")
      .addDropdown((dropdown) => {
        dropdown.addOption("1", "Одна колонка");
        dropdown.addOption("2", "Две колонки");
        dropdown.setValue(String(this.plugin.settings.featuresColumns));
        dropdown.onChange(async (value) => {
          this.plugin.settings.featuresColumns = value === "1" ? 1 : 2;
          await this.plugin.saveSettings();
          this.plugin.refreshViews();
        });
      });

    containerEl.createEl("h3", { text: "Цвета кубов судьбы" });
    const diceBlock = el("div", { cls: "cs-settings-dice" });
    containerEl.append(diceBlock);

    for (const die of this.plugin.config.fateDice.dice) {
      const color = this.plugin.settings.dieColors[die.id] ?? die.color;
      const line = el(
        "div",
        { cls: "cs-settings-die" },
        el("span", { cls: "cs-fate-dot", style: { "--die-color": color }, text: die.code }),
        el("span", { cls: "cs-settings-die-name", text: die.name }),
      );
      hint(line, die.hint);

      const input = el("input", { cls: "cs-color-input", attr: { type: "color" } });
      input.value = color;
      input.addEventListener("change", async () => {
        this.plugin.settings.dieColors[die.id] = input.value;
        await this.plugin.saveSettings();
        this.plugin.refreshViews();
        this.display();
      });
      line.append(input);
      diceBlock.append(line);
    }

    new Setting(containerEl)
      .setName("Перечитать конфиги")
      .setDesc("Загрузить config/*.json заново (после ручной правки таблиц)")
      .addButton((btn) => {
        btn.setButtonText("Перечитать").onClick(async () => {
          await this.plugin.reloadConfig();
          this.plugin.refreshViews();
          this.display();
        });
      });

    containerEl.createEl("h3", { text: "Служебное" });
    containerEl.createEl("p", {
      cls: "cs-muted",
      text: `Папка плагина: ${this.plugin.pluginDir}`,
    });
    containerEl.createEl("p", {
      cls: "cs-muted",
      text: `Персонажей: ${this.plugin.characters.length}`,
    });
  }
}
