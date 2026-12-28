import { App, Modal } from "obsidian";
import type {
  ArmorData,
  Character,
  ConfigBundle,
  EquipmentItem,
  FeatureBonus,
  FeatureBonusKind,
  FeatureEntry,
  WeaponData,
} from "../model/types.ts";
import { defaultWeaponData } from "../model/character.ts";
import { button, checkbox, el, hint, numberInput, selectField, textArea, textInput } from "./dom.ts";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function modalTitle(parent: HTMLElement, text: string): void {
  parent.createEl("h2", { text, cls: "cs-modal-title" });
}

function row(parent: HTMLElement, label: string, control: HTMLElement): HTMLElement {
  const line = el("div", { cls: "cs-form-row" }, el("label", { cls: "cs-form-label", text: label }), control);
  parent.append(line);
  return line;
}

/* ---------- Особенность ---------- */

export class FeatureModal extends Modal {
  private draft: FeatureEntry;

  constructor(
    app: App,
    private readonly config: ConfigBundle,
    private readonly skillOptions: { value: string; label: string }[],
    feature: FeatureEntry,
    private readonly onSave: (feature: FeatureEntry) => void,
  ) {
    super(app);
    this.draft = clone(feature);
  }

  onOpen(): void {
    this.render();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private render(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass("cs-modal");
    modalTitle(root, "Особенность");

    row(root, "Название", textInput(this.draft.name, (v) => (this.draft.name = v), { placeholder: "Дестреза" }));
    row(
      root,
      "Описание",
      textArea(this.draft.description, (v) => (this.draft.description = v), { placeholder: "Стиль, требования, эффект" }),
    );

    root.createEl("h3", { text: "Бонусы", cls: "cs-modal-subtitle" });
    const list = el("div", { cls: "cs-bonus-list" });
    root.append(list);
    this.draft.bonuses.forEach((bonus, index) => list.append(this.bonusRow(bonus, index)));

    root.append(
      el(
        "div",
        { cls: "cs-modal-actions" },
        button("Добавить бонус", () => {
          this.draft.bonuses.push({ label: "", value: 0, kind: "note" });
          this.render();
        }),
        button("Сохранить", () => {
          this.onSave(this.draft);
          this.close();
        }, "cs-btn-accent"),
      ),
    );
  }

  private bonusRow(bonus: FeatureBonus, index: number): HTMLElement {
    const wrapper = el("div", { cls: "cs-bonus-row" });

    wrapper.append(
      textInput(bonus.label, (v) => (bonus.label = v), { placeholder: "Название бонуса", cls: "cs-bonus-label" }),
      numberInput(bonus.value, (v) => (bonus.value = v), { cls: "cs-bonus-value" }),
    );

    const kinds: { value: FeatureBonusKind; label: string }[] = [
      { value: "note", label: "Справка" },
      { value: "skill", label: "Навык" },
      { value: "stat", label: "Характеристика" },
      { value: "weapon", label: "Проверка оружием" },
    ];
    wrapper.append(
      selectField(bonus.kind, kinds, (value) => {
        bonus.kind = value as FeatureBonusKind;
        this.render();
      }),
    );

    if (bonus.kind === "skill") {
      const options = [{ value: "", label: "— навык —" }, ...this.skillOptions];
      wrapper.append(selectField(bonus.targetId ?? "", options, (value) => (bonus.targetId = value || undefined)));
    } else if (bonus.kind === "stat") {
      const options = [{ value: "", label: "— характеристика —" }, ...this.config.stats.stats.map((s) => ({ value: s.id, label: s.name }))];
      wrapper.append(selectField(bonus.targetId ?? "", options, (value) => (bonus.targetId = value || undefined)));
    } else if (bonus.kind === "weapon") {
      const options = [{ value: "", label: "любое оружие" }, ...this.config.weaponTypes.types.map((t) => ({ value: t.id, label: t.name }))];
      wrapper.append(
        selectField(bonus.weaponTypes?.[0] ?? "", options, (value) => {
          bonus.weaponTypes = value ? [value] : [];
        }),
      );
    }

    wrapper.append(
      button("✕", () => {
        this.draft.bonuses.splice(index, 1);
        this.render();
      }, "cs-btn-danger"),
    );
    return wrapper;
  }
}

/* ---------- Судьба и кубы ---------- */

export class FateModal extends Modal {
  constructor(
    app: App,
    private readonly config: ConfigBundle,
    private readonly character: Character,
    private readonly onSave: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass("cs-modal");
    modalTitle(root, "Судьба");

    const resources = this.character.resources;
    row(
      root,
      "Значение Судьбы",
      numberInput(resources.fate, (v) => (resources.fate = v), { onCommit: () => this.onSave(), min: 0 }),
    );

    const list = el("div", { cls: "cs-fate-list" });
    root.append(list);
    for (const die of this.config.fateDice.dice) {
      const spent = resources.fateDiceSpent[die.id] ?? 0;
      const total = resources.fateDice[die.id] ?? 0;
      const counter = el(
        "div",
        { cls: "cs-fate-row" },
        el("span", { cls: "cs-fate-dot", style: { background: die.color }, text: die.code }),
        el("span", { cls: "cs-fate-name", text: die.name }),
        button("−", () => {
          resources.fateDice[die.id] = Math.max(0, (resources.fateDice[die.id] ?? 0) - 1);
          resources.fateDiceSpent[die.id] = Math.min(spent, resources.fateDice[die.id]);
          this.onSave();
          this.onOpen();
        }),
        el("span", { cls: "cs-fate-count", text: `${spent}/${total}` }),
        button("+", () => {
          resources.fateDice[die.id] = (resources.fateDice[die.id] ?? 0) + 1;
          this.onSave();
          this.onOpen();
        }),
      );
      hint(counter, `${die.hint}\nПотрачено/всего: ${spent}/${total}`);
      list.append(counter);
    }

    root.append(
      el(
        "div",
        { cls: "cs-modal-actions" },
        button("Сбросить потраченные", () => {
          for (const die of this.config.fateDice.dice) resources.fateDiceSpent[die.id] = 0;
          this.onSave();
          this.onOpen();
        }),
        button("Закрыть", () => this.close(), "cs-btn-accent"),
      ),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/* ---------- Оружие ---------- */

const NOTICE = [
  { value: "З", label: "З — заметное" },
  { value: "ОЗ", label: "ОЗ — очень заметное" },
  { value: "МЗ", label: "МЗ — малозаметное" },
  { value: "НЗ", label: "НЗ — незаметное" },
];
const RELIABILITY = [
  { value: "Н", label: "Н — надёжное" },
  { value: "ОН", label: "ОН — очень надёжное" },
  { value: "НН", label: "НН — ненадёжное" },
];

export class WeaponModal extends Modal {
  private draft: WeaponData;

  constructor(
    app: App,
    private readonly config: ConfigBundle,
    private readonly item: EquipmentItem,
    private readonly character: Character,
    private readonly onSave: () => void,
  ) {
    super(app);
    this.draft = item.weapon
      ? clone(item.weapon)
      : { ...defaultWeaponData(config) };
    if (!Array.isArray(this.draft.damages)) {
      this.draft.damages = [{ typeId: config.damageTypes.types[0]?.id ?? "Р", dice: "1d10" }];
    }
  }

  onOpen(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass("cs-modal");
    modalTitle(root, `Оружие: ${this.item.name}`);

    row(root, "Название", textInput(this.item.name, (v) => (this.item.name = v)));
    row(
      root,
      "Тип",
      selectField(
        this.draft.typeId,
        this.config.weaponTypes.types.map((t) => ({ value: t.id, label: `${t.id} — ${t.name}` })),
        (v) => (this.draft.typeId = v),
      ),
    );
    row(root, "Точность", numberInput(this.draft.accuracy, (v) => (this.draft.accuracy = v)));
    row(root, "Заметность", selectField(this.draft.notice, NOTICE, (v) => (this.draft.notice = v)));
    root.createEl("h3", { text: "Урон", cls: "cs-modal-subtitle" });
    const damageHint = el("div", { cls: "cs-muted", text: this.config.damageTypes.hint ?? "" });
    root.append(damageHint);
    const damageList = el("div", { cls: "cs-damage-list" });
    root.append(damageList);
    this.draft.damages.forEach((entry, index) => {
      const line = el(
        "div",
        { cls: "cs-damage-row" },
        selectField(
          entry.typeId,
          this.config.damageTypes.types.map((t) => ({ value: t.id, label: `${t.id} — ${t.name}` })),
          (v) => (entry.typeId = v),
        ),
        textInput(entry.dice, (v) => (entry.dice = v), { placeholder: "2d10+3" }),
        button(
          "✕",
          () => {
            this.draft.damages.splice(index, 1);
            this.onOpen();
          },
          "cs-btn-danger",
        ),
      );
      damageList.append(line);
    });
    root.append(
      button("+ тип урона", () => {
        this.draft.damages.push({ typeId: this.config.damageTypes.types[0]?.id ?? "Р", dice: "1d10" });
        this.onOpen();
      }),
    );
    row(root, "Скорость", numberInput(this.draft.speed, (v) => (this.draft.speed = v), { min: 0, step: 0.5 }));
    row(root, "Надёжность", selectField(this.draft.reliability, RELIABILITY, (v) => (this.draft.reliability = v)));
    row(root, "Дальность", textInput(this.draft.range, (v) => (this.draft.range = v), { placeholder: "БС" }));
    row(root, "Особое", textArea(this.draft.special, (v) => (this.draft.special = v)));

    root.createEl("h3", { text: "Бонусы оружия", cls: "cs-modal-subtitle" });
    for (const bonus of this.config.weaponBonuses.bonuses) {
      const line = el(
        "div",
        { cls: "cs-check-row" },
        checkbox(this.draft.bonusIds.includes(bonus.id), (checked) => {
          this.draft.bonusIds = checked
            ? [...new Set([...this.draft.bonusIds, bonus.id])]
            : this.draft.bonusIds.filter((id) => id !== bonus.id);
        }),
        el("span", { text: bonus.name }),
      );
      hint(line, bonus.hint);
      root.append(line);
    }

    root.createEl("h3", { text: "Переопределение расчёта", cls: "cs-modal-subtitle" });
    const override = (this.draft.override ??= {});
    row(
      root,
      "Характеристика",
      selectField(
        override.statId ?? "",
        [{ value: "", label: "по типу оружия" }, { value: "__none__", label: "без характеристики" }, ...this.config.stats.stats.map((s) => ({ value: s.id, label: s.name }))],
        (v) => {
          override.statId = v === "" ? undefined : v === "__none__" ? null : v;
        },
      ),
    );
    row(
      root,
      "Навык",
      selectField(
        override.skillId ?? "",
        [{ value: "", label: "по типу оружия" }, { value: "__none__", label: "без навыка" }, ...this.character.skills.map((s) => ({ value: s.id, label: s.name }))],
        (v) => {
          override.skillId = v === "" ? undefined : v === "__none__" ? null : v;
        },
      ),
    );
    row(
      root,
      "Фехтование",
      selectField(
        override.fencing === null ? "no" : override.fencing === undefined ? "auto" : "yes",
        [
          { value: "auto", label: "по типу оружия" },
          { value: "yes", label: "учитывать" },
          { value: "no", label: "не учитывать" },
        ],
        (v) => {
          override.fencing = v === "auto" ? undefined : v === "yes";
        },
      ),
    );
    row(
      root,
      "Правка к броску",
      numberInput(override.extraBonus ?? 0, (v) => (override.extraBonus = v)),
    );

    root.createEl("h3", { text: "Бонусы к характеристикам", cls: "cs-modal-subtitle" });
    const bonusGrid = el("div", { cls: "cs-statbonus-grid" });
    root.append(bonusGrid);
    for (const stat of this.config.stats.stats) {
      const current = this.draft.statBonuses?.[stat.id] ?? 0;
      bonusGrid.append(
        el(
          "div",
          { cls: "cs-statbonus-row" },
          el("span", { text: stat.name }),
          numberInput(current, (v) => {
            this.draft.statBonuses ??= {};
            if (v === 0) delete this.draft.statBonuses[stat.id];
            else this.draft.statBonuses[stat.id] = v;
          }),
        ),
      );
    }

    root.append(
      el(
        "div",
        { cls: "cs-modal-actions" },
        button("Сохранить", () => {
          this.item.weapon = this.draft;
          this.onSave();
          this.close();
        }, "cs-btn-accent"),
      ),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/* ---------- Броня ---------- */

export class ArmorModal extends Modal {
  private draft: ArmorData;

  constructor(
    app: App,
    private readonly config: ConfigBundle,
    private readonly item: EquipmentItem,
    private readonly onSave: () => void,
  ) {
    super(app);
    this.draft = clone(item.armor ?? ({} as ArmorData));
  }

  onOpen(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass("cs-modal");
    modalTitle(root, `Броня: ${this.item.name}`);

    row(root, "Название", textInput(this.item.name, (v) => (this.item.name = v)));
    row(root, "Слой (1 — верхний)", numberInput(this.draft.layer, (v) => (this.draft.layer = Math.max(1, Math.floor(v))), { min: 1 }));

    root.createEl("h3", { text: "Очки брони по зонам", cls: "cs-modal-subtitle" });
    const grid = el("div", { cls: "cs-zone-grid" });
    root.append(grid);
    for (const zone of this.config.hitZones.zones) {
      grid.append(
        el(
          "div",
          { cls: "cs-zone-row" },
          el("span", { text: `${zone.name}` }),
          numberInput(this.draft.ob[zone.id] ?? 0, (v) => (this.draft.ob[zone.id] = v), { min: 0 }),
        ),
      );
    }

    row(root, "Заметки", textArea(this.draft.notes, (v) => (this.draft.notes = v)));

    root.append(
      el(
        "div",
        { cls: "cs-modal-actions" },
        button("Сохранить", () => {
          this.item.armor = this.draft;
          this.onSave();
          this.close();
        }, "cs-btn-accent"),
      ),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/* ---------- Подтверждение ---------- */

export class PromptModal extends Modal {
  constructor(
    app: App,
    private readonly title: string,
    private readonly initial: string,
    private readonly onSubmit: (value: string) => void,
    private readonly multiline = false,
  ) {
    super(app);
  }

  onOpen(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass("cs-modal");
    modalTitle(root, this.title);
    const control = this.multiline
      ? textArea(this.initial, () => {}, { placeholder: "" })
      : textInput(this.initial, () => {});
    control.classList.add("cs-prompt-input");
    root.append(control);
    root.append(
      el(
        "div",
        { cls: "cs-modal-actions" },
        button("Отмена", () => this.close()),
        button("Сохранить", () => {
          this.onSubmit(control.value);
          this.close();
        }, "cs-btn-accent"),
      ),
    );
    window.setTimeout(() => control.focus(), 50);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class ConfirmModal extends Modal {
  constructor(
    app: App,
    private readonly title: string,
    private readonly text: string,
    private readonly onConfirm: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass("cs-modal");
    modalTitle(root, this.title);
    root.append(el("p", { text: this.text }));
    root.append(
      el(
        "div",
        { cls: "cs-modal-actions" },
        button("Отмена", () => this.close()),
        button("Удалить", () => {
          this.onConfirm();
          this.close();
        }, "cs-btn-danger"),
      ),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
