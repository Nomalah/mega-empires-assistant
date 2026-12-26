import { cheapAdvances, ERAS, getEmpire, MAX_CITIES, MAX_TOKENS, PHASES, trackOf, type Era, type SetId } from "./data.ts";
import { blocksOf } from "./setups.ts";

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
  /** Length of the Trade phase. */
  tradeMinutes?: number;
}

export type AstChoice = "advance" | "stay" | "back";

export interface Player {
  empire: string;
  census: number | null;
  cities: number;
  military: boolean;
  /** Owns Wonder of the World, which counts as a city on the A.S.T. */
  wonder?: boolean;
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
  /** Trade Cards has two steps: first everyone is dealt cards, then they can buy more. */
  step?: "deal" | "buy";
  /** When the Trade phase's timer runs out. */
  tradeEndsAt?: number;
  /** The players have been told that the timer ran out. */
  tradeAlarm?: boolean;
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
  /** Has asked the game masters for help. Holds the name of the one who is on their way. */
  help?: { by: string | null };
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
  /** The server's clock when it sent this, because a phone's own clock can be off. */
  now: number;
}

/** An error whose message is safe and useful to show to the person who caused it. */
export class RuleError extends Error {}

const CENSUS_PHASE = PHASES.findIndex((p) => p.input === "census");
export const MOVEMENT_PHASE = CENSUS_PHASE + 1;

export const TRADE_CARDS_PHASE = PHASES.findIndex((p) => p.name === "Trade Cards");
export const TRADE_PHASE = TRADE_CARDS_PHASE + 1;
export const DEFAULT_TRADE_MINUTES = 10;
export const MAX_TRADE_MINUTES = 120;

export const TAX_PHASE = 0;

/** What a player has to pay at the normal tax rate, and whether cities will revolt because the stock is too small. */
export function taxOutlook(p: Player, stock: number | null): { due: number; risk: "none" | "possible" | "likely" | "certain"; revolting?: number } {
  const due = p.cities * 2;
  if (stock === null) {
    // The population was counted last turn, so this is only a guess. Tokens on the board can't be in stock.
    return { due, risk: p.census !== null && MAX_TOKENS - p.census < due ? "likely" : "possible" };
  }
  return stock >= due ? { due, risk: "none" } : { due, risk: "certain", revolting: p.cities - Math.floor(stock / 2) };
}

export const isBuying = (g: GameState) => g.phase === TRADE_CARDS_PHASE && g.step === "buy";

/** The number of a phase, and the letter of one of its steps, as in the rulebook. */
export const stepNumber = (phase: number, step?: number) => `${phase + 1}${step === undefined ? "" : "abc"[step]}`;

/** Which lettered step the game is in. Only Trade Cards goes through its steps one by one. */
export const currentStep = (g: GameState) => (g.phase === TRADE_CARDS_PHASE ? (isBuying(g) ? 1 : 0) : undefined);

/** The current phase or step with its number, such as "6a Deal Trade Cards". */
export function phaseTitle(g: GameState) {
  const step = currentStep(g);
  const { name, steps } = PHASES[g.phase]!;
  return { number: stepNumber(g.phase, step), name: step === undefined ? name : steps![step]! };
}

/** What everyone has to do now. */
export const todo = (g: GameState) =>
  isBuying(g) ? "You can buy trade cards from stack 9 for 15 treasury tokens each. Some civilization advances add other stacks." : PHASES[g.phase]!.todo;

/** Whether players confirm now. The dealer works through phase 6a, and a timer ends the Trade phase. */
export const needsConfirm = (g: GameState, config: Config) =>
  g.phase !== TRADE_PHASE && (g.phase !== TRADE_CARDS_PHASE || isBuying(g)) && !!config.confirm[g.phase];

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
  for (const p of g.players) confirmAutomatically(g, config, p);
}

export function checkConfig(config: Config): void {
  if (config.sets.length === 0 || config.empires.length === 0) throw new RuleError("Choose at least one set with empires.");
  if (config.tradeMinutes !== undefined) whole(config.tradeMinutes, MAX_TRADE_MINUTES, "The time for trading", 1);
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

/**
 * The lines in which trade cards are dealt and then bought: fewest cities first, ties by A.S.T.-Ranking.
 * Each trade block has its own stacks, so it has its own line. Players without cities are dealt nothing, but can buy.
 */
export function cardLines(g: GameState): Player[][] {
  const blocks = blocksOf(g.players.map((p) => p.empire));
  const inLine = g.players.filter((p) => isBuying(g) || p.cities > 0).toSorted((a, b) => a.cities - b.cities);
  const lines = new Map<string | undefined, Player[]>();
  for (const p of inLine) {
    const block = blocks.get(p.empire);
    lines.set(block, [...(lines.get(block) ?? []), p]);
  }
  return [...lines.values()];
}

export const lastSpace = (empire: string, config: Config) => trackOf(empire, config.expert).last;

export const eraAt = (empire: string, space: number, config: Config): number =>
  trackOf(empire, config.expert).starts.findLastIndex((start) => space >= start);

export function nextRequirement(p: Player, config: Config): { era: Era; cities: number; also?: string } {
  const era = ERAS[eraAt(p.empire, p.ast + 1, config)]!;
  const { cities, also } = config.expert ? era.expert : era.basic;
  return { era, cities, also: also?.replace("{cheap}", String(cheapAdvances(p.empire))) };
}

export const astCities = (p: Player) => p.cities + (p.wonder ? 1 : 0);

/** The expert game moves a marker back when its player has no cities, except in the Stone Age. */
export const mustGoBack = (p: Player, config: Config) => config.expert && astCities(p) === 0 && eraAt(p.empire, p.ast, config) > 0;

/**
 * What a marker does on the A.S.T., or null when that depends on the player's civilization advances.
 * The app doesn't track those. They're never lost, so entering an age is the only time to ask.
 */
export function automaticMove(p: Player, config: Config): AstChoice | null {
  if (mustGoBack(p, config)) return "back";
  if (p.ast >= lastSpace(p.empire, config)) return "stay";
  const need = nextRequirement(p, config);
  if (astCities(p) < need.cities) return "stay";
  const entering = eraAt(p.empire, p.ast + 1, config) !== eraAt(p.empire, p.ast, config);
  return entering && need.also ? null : "advance";
}

/** Whether this player has nothing to decide now, so that the app confirms for them. */
export function isAutomatic(g: GameState, config: Config, p: Player): boolean {
  if (!needsConfirm(g, config)) return false;
  return (g.phase === TAX_PHASE && p.cities === 0) || (PHASES[g.phase]!.input === "ast" && automaticMove(p, config) !== null);
}

function confirmAutomatically(g: GameState, config: Config, p: Player): void {
  p.confirmed = isAutomatic(g, config, p);
  p.choice = p.confirmed && PHASES[g.phase]!.input === "ast" ? automaticMove(p, config) : null;
}

export const isOrderedMovement = (g: GameState, config: Config) =>
  g.phase === MOVEMENT_PHASE && config.movement === "ordered" && config.confirm[g.phase]!;

/** Players the game is waiting for right now. */
export function waitingFor(g: GameState, config: Config): Player[] {
  if (g.status !== "playing" || !needsConfirm(g, config)) return [];
  if (isOrderedMovement(g, config)) return movementOrder(g.players).filter((p) => !p.confirmed).slice(0, 1);
  if (isBuying(g)) return cardLines(g).flatMap((line) => line.find((p) => !p.confirmed) ?? []);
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
  if (!needsConfirm(g, config)) throw new RuleError("The host moves this phase on.");
  if (p.confirmed) return;
  if (!waitingFor(g, config).includes(p)) throw new RuleError("It isn't your turn yet.");
  const input = PHASES[g.phase]!.input;
  if (input === "census") p.census = whole(answer.value, MAX_TOKENS, "Your population");
  if (input === "cities") p.cities = whole(answer.value, MAX_CITIES, "Your city count");
  if (input === "ast") {
    const choice = answer.choice;
    if (choice !== "advance" && choice !== "stay" && choice !== "back") throw new RuleError("Choose whether your marker moves.");
    if (choice === "advance") {
      const need = nextRequirement(p, config);
      if (p.ast >= lastSpace(p.empire, config)) throw new RuleError("Your marker is already on the last space.");
      if (astCities(p) < need.cities) throw new RuleError(`You need at least ${need.cities} cities to advance. You entered ${p.cities}.`);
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
const LAST_PHASE = PHASES.length - 1;
export const isSkipped = (g: GameState, config: Config, phase: number) =>
  !!config.skipWithoutCities && (g.phase < TRADE_CARDS_PHASE || g.phase === LAST_PHASE) && phase >= TRADE_CARDS_PHASE && phase < LAST_PHASE && g.players.every((p) => p.cities === 0);

export function advance(g: GameState, config: Config, now: number): void {
  if (g.status !== "playing") throw new RuleError("The game isn't running.");
  if (PHASES[g.phase]!.input === "ast") {
    for (const p of g.players) {
      if (p.choice === "advance") p.ast += 1;
      if (p.choice === "back") p.ast -= 1;
    }
  }
  if (g.phase === TRADE_CARDS_PHASE && !isBuying(g)) g.step = "buy";
  else {
    delete g.step;
    g.phase = isSkipped(g, config, g.phase + 1) ? LAST_PHASE : g.phase + 1;
  }
  if (g.phase === PHASES.length) {
    g.phase = 0;
    g.turn += 1;
    if (config.expert && inLastAge(g, config)) g.finalTurn ??= g.turn;
  }
  g.phaseStartedAt = now;
  if (g.phase === TRADE_CARDS_PHASE) g.step ??= "deal";
  delete g.tradeEndsAt;
  delete g.tradeAlarm;
  if (g.phase === TRADE_PHASE) g.tradeEndsAt = now + (config.tradeMinutes ?? DEFAULT_TRADE_MINUTES) * 60_000;
  for (const p of g.players) confirmAutomatically(g, config, p);
}

/** Takes back an answer, so the player can give another one. */
export function unconfirm(g: GameState, config: Config, empire: string): void {
  const p = findPlayer(g, empire);
  if (isAutomatic(g, config, p)) throw new RuleError("There's nothing to answer in this phase.");
  p.confirmed = false;
}

/** Gives the Trade phase more or less time. Once the time is up, more time counts from now. */
export function addTradeTime(g: GameState, minutes: unknown, now: number): void {
  if (g.status !== "playing" || g.tradeEndsAt === undefined) throw new RuleError("The trade timer isn't running.");
  const change = whole(minutes, MAX_TRADE_MINUTES, "The extra time", -MAX_TRADE_MINUTES) * 60_000;
  g.tradeEndsAt = Math.min(now + MAX_TRADE_MINUTES * 60_000, Math.max(now, Math.max(now, g.tradeEndsAt) + change));
  if (g.tradeEndsAt > now) delete g.tradeAlarm;
}

export function edit(g: GameState, config: Config, empire: string, patch: Record<string, unknown>): void {
  const p = findPlayer(g, empire);
  if ("census" in patch) p.census = whole(patch.census, MAX_TOKENS, "Population");
  if ("cities" in patch) p.cities = whole(patch.cities, MAX_CITIES, "The city count");
  if ("ast" in patch) p.ast = whole(patch.ast, lastSpace(empire, config), "The A.S.T. space", 1);
  if (g.finalTurn !== undefined && !inLastAge(g, config)) delete g.finalTurn;
  if ("military" in patch) p.military = patch.military === true;
  if ("wonder" in patch) p.wonder = patch.wonder === true;
  // A correction can change what the app decided for this player.
  const decides = g.phase === TAX_PHASE ? !p.confirmed || p.cities > 0 : PHASES[g.phase]!.input === "ast";
  if (g.status === "playing" && decides && ["cities", "ast", "wonder"].some((key) => key in patch)) confirmAutomatically(g, config, p);
}

export function findPlayer(g: GameState, empire: string): Player {
  const p = g.players.find((x) => x.empire === empire);
  if (!p) throw new RuleError("That empire isn't in this game.");
  return p;
}
