import { cheapAdvances, ERAS, getEmpire, MAX_CITIES, MAX_TOKENS, PHASES, trackOf, type Era, type SetId } from "./data.ts";

export interface Config {
  sets: SetId[];
  /** Empires in play, which people can pick, in A.S.T.-Ranking order. */
  empires: string[];
  expert: boolean;
  /** For each phase, whether every player has to confirm before the game moves on. */
  confirm: boolean[];
  /** "ordered" makes players move one at a time, in census order. */
  movement: "together" | "ordered";
  autoAdvance: boolean;
  /** Goes from City Construction straight to the A.S.T. while nobody has a city. */
  skipWithoutCities?: boolean;
}

export type AstChoice = "advance" | "stay" | "back";

export interface Player {
  empire: string;
  census: number | null;
  cities: number;
  military: boolean;
  /** Space on the A.S.T., from 1. */
  ast: number;
  confirmed: boolean;
  choice: AstChoice | null;
}

export interface GameState {
  /** People gather in the lobby. The host then opens empire selection, and then starts the game. */
  status: "lobby" | "picking" | "playing" | "finished";
  turn: number;
  phase: number;
  phaseStartedAt: number;
  /** The expert game's last turn, once someone has entered the last age. */
  finalTurn?: number;
  /** In A.S.T.-Ranking order. Empty until the host starts the game. */
  players: Player[];
}

/** Someone who joined with the game code. They have no empire until they pick one. */
export interface Person {
  id: string;
  name: string;
  empire: string | null;
}

export interface PublicPerson extends Person {
  /** Has the app open right now. */
  online: boolean;
  /** Can be reached by notification when the app is closed. */
  push: boolean;
  /** Someone on another phone says they're this person and is waiting for the host to agree. */
  rejoining: boolean;
}

/** What every screen receives. */
export interface PublicGame extends GameState {
  code: string;
  config: Config;
  people: PublicPerson[];
  canGoBack: boolean;
}

/** An error whose message is safe and useful to show to the person who caused it. */
export class RuleError extends Error {}

const CENSUS_PHASE = PHASES.findIndex((p) => p.input === "census");
export const MOVEMENT_PHASE = CENSUS_PHASE + 1;

export const empireName = (id: string) => getEmpire(id).name;

export const newLobby = (): GameState => ({ status: "lobby", turn: 1, phase: 0, phaseStartedAt: 0, players: [] });

/** Starts with the empires that were picked. The rest are left out of the game. */
export function start(g: GameState, config: Config, picked: Set<string>, now: number): void {
  if (g.status !== "picking") throw new RuleError("Open empire selection first.");
  if (picked.size === 0) throw new RuleError("Nobody has picked an empire yet.");
  g.status = "playing";
  g.phaseStartedAt = now;
  g.players = config.empires
    .filter((empire) => picked.has(empire))
    .map((empire) => ({
      empire,
      census: null,
      cities: 0,
      military: false,
      ast: 1,
      confirmed: false,
      choice: null,
    }));
}

export function checkConfig(config: Config): void {
  if (config.sets.length === 0 || config.empires.length === 0) throw new RuleError("Choose at least one set with empires.");
  if (config.confirm.length !== PHASES.length) throw new RuleError("The list of phases isn't valid.");
}

/** Highest census first, ties by A.S.T.-Ranking. Military holders go after everyone else. */
export function movementOrder(players: Player[]): Player[] {
  const rank = new Map(players.map((p, i) => [p.empire, i]));
  return players.toSorted(
    (a, b) =>
      Number(a.military) - Number(b.military) ||
      (b.census ?? -1) - (a.census ?? -1) ||
      rank.get(a.empire)! - rank.get(b.empire)!,
  );
}

export const lastSpace = (empire: string, config: Config) => trackOf(empire, config.expert).last;

export const eraAt = (empire: string, space: number, config: Config): number =>
  trackOf(empire, config.expert).starts.findLastIndex((start) => space >= start);

export function nextRequirement(p: Player, config: Config): { era: Era; cities: number; also?: string } {
  const era = ERAS[eraAt(p.empire, p.ast + 1, config)]!;
  const { cities, also } = config.expert ? era.expert : era.basic;
  return { era, cities, also: also?.replace("{cheap}", String(cheapAdvances(p.empire))) };
}

/** The expert game moves a marker back when its player has no cities, except in the Stone Age. */
export const mustGoBack = (p: Player, config: Config) => config.expert && p.cities === 0 && eraAt(p.empire, p.ast, config) > 0;

export const isOrderedMovement = (g: GameState, config: Config) =>
  g.phase === MOVEMENT_PHASE && config.movement === "ordered" && config.confirm[g.phase]!;

/** Players the game is waiting for right now. */
export function waitingFor(g: GameState, config: Config): Player[] {
  if (g.status !== "playing" || !config.confirm[g.phase]) return [];
  if (isOrderedMovement(g, config)) return movementOrder(g.players).filter((p) => !p.confirmed).slice(0, 1);
  return g.players.filter((p) => !p.confirmed);
}

const inLastAge = (g: GameState, config: Config) => g.players.some((p) => eraAt(p.empire, p.ast, config) === ERAS.length - 1);

/** Tells everyone when the game is about to end. The expert game plays one more turn after someone enters the last age. */
export function endNotice(g: GameState, config: Config): string | null {
  if (g.status !== "playing") return null;
  if (!config.expert) return inLastAge(g, config) ? "The last A.S.T. space has been reached. The game ends now." : null;
  if (g.finalTurn === undefined) return null;
  return g.turn > g.finalTurn ? "The final turn is over. The game ends now." : "This is the final turn.";
}

function whole(value: unknown, max: number, label: string, min = 0): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max)
    throw new RuleError(`${label} has to be a whole number from ${min} to ${max}.`);
  return value;
}

export function confirm(g: GameState, config: Config, empire: string, answer: { value?: unknown; choice?: unknown }): void {
  const p = findPlayer(g, empire);
  if (g.status !== "playing") throw new RuleError("The game isn't running.");
  if (!config.confirm[g.phase]) throw new RuleError("The host moves this phase on.");
  if (p.confirmed) return;
  if (!waitingFor(g, config).includes(p)) throw new RuleError("It isn't your turn to move yet.");
  const input = PHASES[g.phase]!.input;
  if (input === "census") p.census = whole(answer.value, MAX_TOKENS, "Your population");
  if (input === "cities") p.cities = whole(answer.value, MAX_CITIES, "Your city count");
  if (input === "ast") {
    const choice = answer.choice;
    if (choice !== "advance" && choice !== "stay" && choice !== "back") throw new RuleError("Choose whether your marker moves.");
    if (choice === "advance") {
      const need = nextRequirement(p, config);
      if (p.ast >= lastSpace(p.empire, config)) throw new RuleError("Your marker is already on the last space.");
      if (p.cities < need.cities) throw new RuleError(`You need at least ${need.cities} cities to advance. You entered ${p.cities}.`);
    }
    if (choice === "back" && !mustGoBack(p, config)) throw new RuleError("Your marker doesn't go back.");
    p.choice = choice;
  }
  p.confirmed = true;
}

/**
 * The rulebook goes from City Construction to the A.S.T. in any turn where nobody has a city.
 * That is decided before Trade Cards: losing the last city later in the turn skips nothing,
 * because players can still hold cards to spend.
 */
const FIRST_CITY_PHASE = PHASES.findIndex((p) => p.name === "Trade Cards");
const LAST_PHASE = PHASES.length - 1;
export const isSkipped = (g: GameState, config: Config, phase: number) =>
  !!config.skipWithoutCities && (g.phase < FIRST_CITY_PHASE || g.phase === LAST_PHASE) && phase >= FIRST_CITY_PHASE && phase < LAST_PHASE && g.players.every((p) => p.cities === 0);

export function advance(g: GameState, config: Config, now: number): void {
  if (g.status !== "playing") throw new RuleError("The game isn't running.");
  if (PHASES[g.phase]!.input === "ast") {
    for (const p of g.players) {
      if (p.choice === "advance") p.ast += 1;
      if (p.choice === "back") p.ast -= 1;
    }
  }
  g.phase = isSkipped(g, config, g.phase + 1) ? LAST_PHASE : g.phase + 1;
  if (g.phase === PHASES.length) {
    g.phase = 0;
    g.turn += 1;
    if (config.expert && inLastAge(g, config)) g.finalTurn ??= g.turn;
  }
  g.phaseStartedAt = now;
  for (const p of g.players) {
    p.confirmed = false;
    p.choice = null;
  }
}

export function edit(g: GameState, config: Config, empire: string, patch: Record<string, unknown>): void {
  const p = findPlayer(g, empire);
  if ("census" in patch) p.census = whole(patch.census, MAX_TOKENS, "Population");
  if ("cities" in patch) p.cities = whole(patch.cities, MAX_CITIES, "The city count");
  if ("ast" in patch) p.ast = whole(patch.ast, lastSpace(empire, config), "The A.S.T. space", 1);
  if (g.finalTurn !== undefined && !inLastAge(g, config)) delete g.finalTurn;
  if ("military" in patch) p.military = patch.military === true;
}

export function findPlayer(g: GameState, empire: string): Player {
  const p = g.players.find((x) => x.empire === empire);
  if (!p) throw new RuleError("That empire isn't in this game.");
  return p;
}
