import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { StoredGame } from "../shared/service.ts";

/** Keeps games in memory and writes each one to its own JSON file. */
export class Store {
  readonly games = new Map<string, StoredGame>();
  readonly #dir: string;

  constructor(dataDir: string) {
    this.#dir = join(dataDir, "games");
    mkdirSync(this.#dir, { recursive: true });
    for (const file of readdirSync(this.#dir)) {
      if (!file.endsWith(".json")) continue;
      const game = JSON.parse(readFileSync(join(this.#dir, file), "utf8")) as StoredGame;
      this.games.set(game.code, game);
    }
  }

  save(game: StoredGame): void {
    this.games.set(game.code, game);
    const path = join(this.#dir, `${game.code}.json`);
    writeFileSync(`${path}.tmp`, JSON.stringify(game), { mode: 0o600 });
    renameSync(`${path}.tmp`, path);
  }
}
