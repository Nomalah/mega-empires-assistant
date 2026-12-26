import { getCalamity } from "./calamities.ts";
import { cheapAdvances, ERAS, getEmpire, MAX_CITIES, MAX_TOKENS, PHASES, trackOf, type Era, type SetId } from "./data.ts";
import { handLimit } from "./cheatsheet.ts";
import {
  answerEvent, dropCalamities, eventActors, familiesIn, isEventStep, keepCalamities, settle, type Held, type Revolt,
} from "./resolution.ts";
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
  /** Shows new ages and major calamities large on the projector. On unless it's false. */
  moments?: boolean;
}

export type AstChoice = "advance" | "stay" | "back";

export interface Player {
  empire: string;
  census: number | null;
  cities: number;
  military: boolean;
  /** Owns Wonder of the World, which counts as a city on the A.S.T. */
  wonder?: boolean;
  /** Tax revolts and calamities this player has been the victim of, for the recap. */
  revolts?: number;
  struck?: number;
  /** Cities at the end of City Construction, for the recap. */
  built?: number;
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
  /** The step of the phase, in phases that the app takes step by step. */
  step?: "revolts" | "deal" | "buy" | "minor" | "major";
  /** Tax revolts this turn. */
  revolts?: Revolt[];
  /** Calamities the players kept this turn, and those they had to discard. */
  calamities?: Held[];
  discards?: { empire: string; id: string }[];
  /** Tokens in stock, from players tied for the most cities in stock. */
  stock?: Record<string, number>;
  /** Everything stands still until a game master ends the break. */
  break?: { since: number; until: number; over?: boolean };
  /** Seconds each phase took, by turn. */
  times?: number[][];
  /** Each empire's population, cities after building, cities at the end and A.S.T. space, by turn. */
  record?: Record<string, number[][]>;
  /** After the game, the projector shows the boards instead of the recap. */
  boards?: boolean;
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
  /** How many calamities each player holds that others can't see yet. */
  faceDown?: Record<string, number>;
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
export const SELECTION_PHASE = PHASES.findIndex((p) => p.input === "calamities");
export const RESOLUTION_PHASE = SELECTION_PHASE + 1;
export const ABILITIES_PHASE = RESOLUTION_PHASE + 1;
export const ADVANCES_PHASE = PHASES.findIndex((p) => p.name === "Civilization Advances");
const CONSTRUCTION_PHASE = PHASES.findIndex((p) => p.input === "cities");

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

/** Turn on whose square the Pirate Incursion token lies, in games with the Far East. */
const PIRATE_INCURSION_TURN = 6;

/** The event that happens as this turn begins. It stays up for two phases, because the first can pass at once. */
export const turnEvent = (g: GameState): string | null =>
  g.status === "playing" && g.turn === PIRATE_INCURSION_TURN && g.phase <= TAX_PHASE + 1 && familiesIn(g).includes("far")
    ? "First resolve Pirate Incursion. Lowest census first, each player moves a pirate ship 1 step."
    : null;

/** The number of a phase, and the letter of one of its steps, as in the rulebook. */
export const stepNumber = (phase: number, step?: number) => `${phase + 1}${step === undefined ? "" : "abcd"[step]}`;

/** The rulebook's names for the steps of a phase. The Far East has a few more. */
export function stepsOf(g: GameState, phase: number): string[] | undefined {
  const { steps, farSteps } = PHASES[phase]!;
  return farSteps && familiesIn(g).includes("far") ? farSteps : steps;
}

/** Which lettered step the game is in, where the app takes them one by one. */
export function currentStep(g: GameState): number | undefined {
  if (g.step) return { revolts: 1, deal: 0, buy: 1, minor: 0, major: 1 }[g.step];
  return g.phase === TAX_PHASE ? 0 : undefined;
}

/** The current phase or step with its number, such as "6a Deal Trade Cards". */
export function phaseTitle(g: GameState) {
  const step = currentStep(g);
  return { number: stepNumber(g.phase, step), name: step === undefined ? PHASES[g.phase]!.name : stepsOf(g, g.phase)![step]! };
}

/** What everyone has to do now. */
export function todo(g: GameState): string {
  if (g.step === "revolts") return "Tax revolts are resolved in A.S.T. order.";
  if (isBuying(g)) return "You can buy trade cards from stack 9 for 15 treasury each. Some civilization advances add other stacks.";
  if (g.phase === ADVANCES_PHASE) return `${PHASES[g.phase]!.todo} Then keep ${handLimit(g.players.length)} commodity cards at most.`;
  return PHASES[g.phase]!.todo;
}

/**
 * Whether the game waits for answers now. In phase 6a the dealer gives them, a timer ends the Trade phase, and
 * phase 9 resolves what players entered in phase 8.
 */
export const needsConfirm = (g: GameState, config: Config) =>
  g.step === "deal" ||
  (g.phase !== TRADE_PHASE && !!config.confirm[g.phase === RESOLUTION_PHASE ? SELECTION_PHASE : g.phase]);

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

/** For phases that go by A.S.T.-Progress: furthest along first, ties by A.S.T.-Ranking. */
export const progressOrder = (players: Player[]) => players.toSorted((a, b) => b.ast - a.ast);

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
  if (!needsConfirm(g, config) || isEventStep(g)) return false;
  return ((g.phase === TAX_PHASE || g.step === "deal") && p.cities === 0) || (PHASES[g.phase]!.input === "ast" && automaticMove(p, config) !== null);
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
  if (isEventStep(g)) return g.players.filter((p) => eventActors(g).includes(p.empire));
  if (g.phase === RESOLUTION_PHASE) return [];
  if (g.phase === TRADE_CARDS_PHASE) return cardLines(g).flatMap((line) => line.find((p) => !p.confirmed) ?? []);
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

export function whole(value: unknown, max: number, label: string, min = 0): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max)
    throw new RuleError(`${label} has to be a whole number from ${min} to ${max}.`);
  return value;
}

export function confirm(g: GameState, config: Config, empire: string, answer: Record<string, unknown>): void {
  const p = findPlayer(g, empire);
  if (g.status !== "playing") throw new RuleError("The game isn't running.");
  if (!needsConfirm(g, config)) throw new RuleError("The host moves this phase on.");
  if (p.confirmed) return;
  if (g.break) throw new RuleError("The game is on a break.");
  if (!waitingFor(g, config).includes(p)) throw new RuleError("It isn't your turn yet.");
  if (isEventStep(g)) return answerEvent(g, empire, answer);
  const input = PHASES[g.phase]!.input;
  if (input === "calamities") keepCalamities(g, empire, answer.held);
  if (g.phase === TAX_PHASE && answer.revolt !== undefined) {
    const cities = whole(answer.revolt, p.cities, "The number of revolting cities", 1);
    g.revolts = [...(g.revolts ?? []).filter((r) => r.empire !== empire), { empire, cities }];
  }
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
  if (g.break) throw new RuleError("End the break first.");
  const turn = g.turn - 1;
  g.times = [...(g.times ?? [])];
  g.times[turn] = [...(g.times[turn] ?? PHASES.map(() => 0))];
  g.times[turn][g.phase]! += Math.max(0, Math.round((now - g.phaseStartedAt) / 1000));
  if (g.phase === CONSTRUCTION_PHASE) for (const p of g.players) p.built = p.cities;
  if (PHASES[g.phase]!.input === "ast") {
    for (const p of g.players) {
      if (p.choice === "advance") p.ast += 1;
      if (p.choice === "back") p.ast -= 1;
    }
    keepRecord(g);
  }
  const holds = (minor: boolean) => !!g.calamities?.some((h) => (getCalamity(h.id).kind === "minor") === minor);
  if (g.step === "deal") g.step = "buy";
  else if (g.phase === TAX_PHASE && !g.step && g.revolts?.length) g.step = "revolts";
  else if (g.step === "minor" && holds(false)) g.step = "major";
  else {
    delete g.step;
    delete g.revolts;
    if (g.phase === RESOLUTION_PHASE) {
      delete g.calamities;
      delete g.discards;
    }
    g.phase = isSkipped(g, config, g.phase + 1) ? LAST_PHASE : g.phase + 1;
  }
  if (g.phase === PHASES.length) {
    g.phase = 0;
    g.turn += 1;
    if (config.expert && inLastAge(g, config)) g.finalTurn ??= g.turn;
  }
  g.phaseStartedAt = now;
  if (g.phase === TRADE_CARDS_PHASE) g.step ??= "deal";
  if (g.phase === RESOLUTION_PHASE && g.calamities?.length) g.step ??= holds(true) ? "minor" : "major";
  delete g.stock;
  delete g.tradeEndsAt;
  delete g.tradeAlarm;
  if (g.phase === TRADE_PHASE) g.tradeEndsAt = now + (config.tradeMinutes ?? DEFAULT_TRADE_MINUTES) * 60_000;
  for (const p of g.players) confirmAutomatically(g, config, p);
  settle(g);
}

/** Notes where everyone stands at the end of a turn, for the recap. */
function keepRecord(g: GameState): void {
  g.record ??= {};
  for (const p of g.players) {
    const rows = [...(g.record[p.empire] ?? [])];
    rows[g.turn - 1] = [p.census ?? 0, p.built ?? p.cities, p.cities, p.ast];
    g.record[p.empire] = rows;
  }
}

export function finish(g: GameState): void {
  if (g.status !== "playing") throw new RuleError("The game isn't running.");
  // The last turn often ends early, so it counts as it stands.
  if (g.players.some((p) => p.census !== null)) keepRecord(g);
  delete g.break;
  g.status = "finished";
}

/** Starts a break, or changes how long it lasts. */
export function takeBreak(g: GameState, minutes: unknown, now: number): void {
  if (g.status !== "playing") throw new RuleError("The game isn't running.");
  g.break = { since: g.break?.since ?? now, until: now + whole(minutes, 24 * 60, "The break", 1) * 60_000 };
}

/** Ends the break. The clocks go on where they stopped. */
export function endBreak(g: GameState, now: number): void {
  if (!g.break) throw new RuleError("There is no break.");
  const pause = now - g.break.since;
  g.phaseStartedAt += pause;
  if (g.tradeEndsAt !== undefined) g.tradeEndsAt += pause;
  delete g.break;
}

/** Takes back an answer, so the player can give another one. */
export function unconfirm(g: GameState, config: Config, empire: string): void {
  const p = findPlayer(g, empire);
  if (g.break) throw new RuleError("The game is on a break.");
  if (isAutomatic(g, config, p) || isEventStep(g) || g.step === "deal") throw new RuleError("You can't take that back.");
  if (g.phase === SELECTION_PHASE) {
    if (g.discards?.some((d) => d.empire === empire)) throw new RuleError("Calamities were already discarded at random.");
    dropCalamities(g, empire);
  }
  if (g.phase === TAX_PHASE) g.revolts = g.revolts?.filter((r) => r.empire !== empire);
  p.confirmed = false;
}

/** Gives the Trade phase more or less time. Once the time is up, more time counts from now. */
export function addTradeTime(g: GameState, minutes: unknown, now: number): void {
  if (g.status !== "playing" || g.tradeEndsAt === undefined || g.break) throw new RuleError("The trade timer isn't running.");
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
  settle(g);
  const decides = isEventStep(g) ? false : g.phase === TAX_PHASE ? !p.confirmed || p.cities > 0 : PHASES[g.phase]!.input === "ast";
  if (g.status === "playing" && decides && ["cities", "ast", "wonder"].some((key) => key in patch)) confirmAutomatically(g, config, p);
}

export function findPlayer(g: GameState, empire: string): Player {
  const p = g.players.find((x) => x.empire === empire);
  if (!p) throw new RuleError("That empire isn't in this game.");
  return p;
}
