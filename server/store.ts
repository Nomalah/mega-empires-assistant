import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PushSubscription } from "web-push";
import type { Config, GameState, Person } from "../shared/game.ts";

export interface Member extends Person {
  token: string;
  subscriptions: PushSubscription[];
  /** Token of another phone that asked to take this person's place. It only works once the host agrees. */
  rejoinToken?: string;
}

export interface StoredGame {
  code: string;
  hostToken: string;
  createdAt: number;
  config: Config;
  state: GameState;
  /** Earlier states, newest last, so the host can go back. */
  history: GameState[];
  members: Member[];
}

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
