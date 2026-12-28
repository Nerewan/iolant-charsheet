import type { App } from "obsidian";
import type { Character, ConfigBundle } from "../model/types.ts";
import { defaultCharacter, makeId, migrateCharacter } from "../model/character.ts";

/** Хранилище персонажей: `<плагин>/data/characters/<id>/character.json`. */
export class CharacterStore {
  constructor(
    private readonly app: App,
    private readonly pluginDir: string,
  ) {}

  private get root(): string {
    return `${this.pluginDir}/data/characters`;
  }

  characterDir(id: string): string {
    return `${this.root}/${id}`;
  }

  characterPath(id: string): string {
    return `${this.characterDir(id)}/character.json`;
  }

  private async ensureFolder(path: string): Promise<void> {
    const adapter = this.app.vault.adapter;
    const parts = path.split("/").filter(Boolean);
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!(await adapter.exists(current))) {
        await adapter.mkdir(current);
      }
    }
  }

  async loadAll(config: ConfigBundle): Promise<Character[]> {
    const adapter = this.app.vault.adapter;
    if (!(await adapter.exists(this.root))) return [];
    const listing = await adapter.list(this.root);
    const characters: Character[] = [];
    for (const folder of listing.folders) {
      const file = `${folder}/character.json`;
      try {
        if (!(await adapter.exists(file))) continue;
        const parsed = JSON.parse(await adapter.read(file)) as Character;
        characters.push(migrateCharacter(parsed, config));
      } catch (err) {
        console.error(`[charsheet] не удалось прочитать ${file}`, err);
      }
    }
    characters.sort((a, b) => a.name.localeCompare(b.name, "ru"));
    return characters;
  }

  async create(name: string, config: ConfigBundle): Promise<Character> {
    const id = makeId("char");
    await this.ensureFolder(this.characterDir(id));
    const character = defaultCharacter(id, name, config);
    await this.save(character);
    return character;
  }

  async save(character: Character): Promise<void> {
    await this.ensureFolder(this.characterDir(character.id));
    character.updatedAt = new Date().toISOString();
    await this.app.vault.adapter.write(this.characterPath(character.id), JSON.stringify(character, null, 2));
  }

  async remove(id: string): Promise<void> {
    const adapter = this.app.vault.adapter;
    const dir = this.characterDir(id);
    if (await adapter.exists(dir)) await adapter.rmdir(dir, true);
  }

  async rename(character: Character, name: string): Promise<void> {
    character.name = name;
    await this.save(character);
  }
}
