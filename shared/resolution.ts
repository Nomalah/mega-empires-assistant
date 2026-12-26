import { CALAMITIES, calamityLimits, getCalamity, overLimit, usesMinor, victimCount, type Calamity } from "./calamities.ts";
import type { Family } from "./cheatsheet.ts";
import { getEmpire, MAX_CITIES, MAX_TOKENS } from "./data.ts";
import { findPlayer, RuleError, whole, type GameState, type Player } from "./game.ts";
import { blocksOf } from "./setups.ts";

// Tax revolts and calamities: who is hit, who gains, and who has to do something next.

/** A calamity that a player kept in phase 8, and what has been decided about it in phase 9. */
export interface Held {
  empire: string;
  id: string;
  /** Who traded it to them. Null when nobody did, or nobody remembers. */
  from: string | null;
  /** The beneficiary. Null when nobody qualifies. Missing until it's decided. */
  gains?: string | null;
  /** The other players its victim chose. */
  victims?: string[];
  /** Who has carried it out. */
  done: string[];
}

export interface Revolt {
  empire: string;
  cities: number;
  gains?: string | null;
  done?: boolean;
}

/** Steps in which only the players involved have something to do. */
export const isEventStep = (g: GameState) => g.step === "revolts" || g.step === "minor" || g.step === "major";

const blocks = (g: GameState) => blocksOf(g.players.map((p) => p.empire));
export function sameBlock(g: GameState, a: string, b: string): boolean {
  const of = blocks(g);
  return of.get(a) === of.get(b);
}

/** The Silk Road's rules keep tax revolts inside a block. Games of only the West and East don't have that rule. */
export const revoltsStayInBlock = (g: GameState) =>
  blocks(g).size > 0 && g.players.some((p) => !["west", "east"].includes(getEmpire(p.empire).set));

/** Which advances and calamities an empire has to do with. */
export function familyOf(g: GameState, empire: string): Family {
  const block = blocks(g).get(empire);
  if (block) return block === "Far East" ? "far" : "west";
  const { set } = getEmpire(empire);
  if (set !== "silk") return set === "west" || set === "east" ? "west" : "far";
  return g.players.some((p) => ["feNorth", "feSouth"].includes(getEmpire(p.empire).set)) ? "far" : "west";
}
export const familiesIn = (g: GameState): Family[] => (["west", "far"] as const).filter((f) => g.players.some((p) => familyOf(g, p.empire) === f));

/** The calamities in this game's trade cards. */
export const calamitiesIn = (g: GameState): Calamity[] =>
  CALAMITIES.filter((c) => c.in.some((f) => familiesIn(g).includes(f)) && (c.kind !== "minor" || usesMinor(g.players.length)));

export const limitsIn = (g: GameState) => calamityLimits(g.players.length, familiesIn(g).includes("far"));

/** Records the calamities a player holds, and discards at random until they're within the limit. */
export function keepCalamities(g: GameState, empire: string, value: unknown, random = Math.random): void {
  if (!Array.isArray(value)) throw new RuleError("Enter your calamities, or none.");
  const allowed = calamitiesIn(g);
  const held: Held[] = value.map((entry) => {
    const calamity = allowed.find((c) => c.id === entry?.id);
    if (!calamity) throw new RuleError("That calamity isn't in this game.");
    const from = calamity.kind === "tradeable" && g.players.some((p) => p.empire === entry.from && p.empire !== empire) ? (entry.from as string) : null;
    return { empire, id: calamity.id, from, done: [] };
  });
  if (new Set(held.map((h) => h.id)).size !== held.length) throw new RuleError("Discard doubles first, and keep the one from your own block.");
  dropCalamities(g, empire);
  while (overLimit(held.map((h) => h.id), limitsIn(g))) {
    const [gone] = held.splice(Math.floor(random() * held.length), 1);
    g.discards = [...(g.discards ?? []), { empire, id: gone!.id }];
  }
  g.calamities = [...(g.calamities ?? []), ...held];
}

export function dropCalamities(g: GameState, empire: string): void {
  g.calamities = g.calamities?.filter((h) => h.empire !== empire);
  g.discards = g.discards?.filter((h) => h.empire !== empire);
}

/** Adds one that a player forgot to enter. */
export function addCalamity(g: GameState, empire: unknown, id: unknown): void {
  if (g.step !== "minor" && g.step !== "major") throw new RuleError("Calamities aren't being resolved now.");
  const calamity = calamitiesIn(g).find((c) => c.id === id);
  if (!calamity) throw new RuleError("That calamity isn't in this game.");
  if (g.step === "major" && calamity.kind === "minor") throw new RuleError("The minor calamities are over. Resolve this one at the table.");
  const player = findPlayer(g, String(empire));
  if (g.calamities?.some((h) => h.id === id && h.empire === player.empire)) throw new RuleError("They already have that calamity.");
  g.calamities = [...(g.calamities ?? []), { empire: player.empire, id: calamity.id, from: null, done: [] }];
  settle(g);
}

const rank = (g: GameState, empire: string) => g.players.findIndex((p) => p.empire === empire);
const byRanking = (g: GameState, held: Held[]) => held.toSorted((a, b) => rank(g, a.empire) - rank(g, b.empire));

const needsGains = (h: Held) => getCalamity(h.id).beneficiary !== undefined && h.gains === undefined;
const needsVictims = (h: Held) => getCalamity(h.id).others !== undefined && h.victims === undefined;
const involved = (h: Held) => [h.empire, ...(h.victims ?? [])];
export const isResolved = (h: Held) => !needsGains(h) && !needsVictims(h) && involved(h).every((e) => h.done.includes(e));

/** The major calamity that is being resolved: the first one that isn't over yet. */
export const currentCalamity = (g: GameState): Calamity | undefined =>
  g.step === "major" ? CALAMITIES.find((c) => c.kind !== "minor" && g.calamities?.some((h) => h.id === c.id && !isResolved(h))) : undefined;

/** The copies being resolved now, in A.S.T.-Ranking order. In the first step, those are all the minor calamities. */
export function currentHeld(g: GameState): Held[] {
  const now = currentCalamity(g);
  const held = g.calamities ?? [];
  return byRanking(g, g.step === "minor" ? held.filter((h) => getCalamity(h.id).kind === "minor") : now ? held.filter((h) => h.id === now.id) : []);
}

export const currentRevolt = (g: GameState): Revolt | undefined =>
  g.step === "revolts" ? g.revolts?.toSorted((a, b) => rank(g, a.empire) - rank(g, b.empire)).find((r) => !r.done) : undefined;

/** Who a victim may choose. */
export function choicesFor(g: GameState, h: Held): string[] {
  const calamity = getCalamity(h.id);
  const same = (g.calamities ?? []).filter((x) => x.id === h.id);
  const taken = new Set(same.flatMap((x) => [...involved(x), x.gains]));
  return g.players
    .filter((p) => !taken.has(p.empire) && (!calamity.others?.needsCity || p.cities > 0) && (calamity.kind !== "fixed" || sameBlock(g, p.empire, h.empire)))
    .map((p) => p.empire);
}

/** The player with the most cities in stock, then the most tokens in stock, then the best A.S.T.-Ranking. */
function mostInStock(g: GameState, pool: Player[]): { gains: string | null } | { ask: string[] } {
  const fewest = Math.min(...pool.map((p) => p.cities));
  const tied = pool.filter((p) => p.cities === fewest);
  if (tied.length <= 1) return { gains: tied[0]?.empire ?? null };
  const stock = (p: Player) => g.stock?.[p.empire];
  const ask = tied.filter((p) => stock(p) === undefined);
  if (ask.length > 0) return { ask: ask.map((p) => p.empire) };
  return { gains: tied.reduce((best, p) => (stock(p)! > stock(best)! ? p : best)).empire };
}

/** The first event that still needs a beneficiary, with the players who might be it. */
function openClaim(g: GameState): { event: Held | Revolt; pool: Player[] } | undefined {
  const revolt = currentRevolt(g);
  if (revolt) {
    if (revolt.gains !== undefined) return;
    return { event: revolt, pool: g.players.filter((p) => !g.revolts!.some((r) => r.empire === p.empire) && (!revoltsStayInBlock(g) || sameBlock(g, p.empire, revolt.empire))) };
  }
  const event = currentHeld(g).find(needsGains);
  return event && { event, pool: g.players.filter((p) => p.empire !== event.empire && (getCalamity(event.id).kind !== "fixed" || sameBlock(g, p.empire, event.empire))) };
}

/** Players who are tied for the most cities in stock, and still have to say how many tokens they have in stock. */
export function askedForStock(g: GameState): string[] {
  const open = openClaim(g);
  const result = open && mostInStock(g, open.pool);
  return result && "ask" in result ? result.ask : [];
}

/** The victim who has to choose other players now. Copies of one calamity go one by one. */
export const choosing = (g: GameState): Held | undefined => (openClaim(g) ? undefined : currentHeld(g).find(needsVictims));

/** Everyone the game is waiting for in these steps. */
export function eventActors(g: GameState): string[] {
  const asked = askedForStock(g);
  if (asked.length > 0) return asked;
  const revolt = currentRevolt(g);
  if (revolt) return [revolt.empire];
  const chooser = choosing(g);
  if (chooser) return [chooser.empire];
  return [...new Set(currentHeld(g).flatMap((h) => involved(h).filter((e) => !h.done.includes(e))))];
}

/** Decides everything the app can decide by itself. */
export function settle(g: GameState): void {
  if (!isEventStep(g)) return;
  for (let open = openClaim(g); open; open = openClaim(g)) {
    const { event, pool } = open;
    if ("from" in event && event.from !== null) event.gains = event.from;
    else {
      const result = mostInStock(g, pool);
      if ("ask" in result) break;
      event.gains = result.gains;
    }
  }
  if (!openClaim(g))
    for (let h = choosing(g); h && choicesFor(g, h).length === 0; h = choosing(g)) h.victims = [];
  const actors = eventActors(g);
  for (const p of g.players) p.confirmed = !actors.includes(p.empire);
}

/** Takes in what a player answered: their stock, the players they chose, or that they've carried it out. */
export function answerEvent(g: GameState, empire: string, answer: Record<string, unknown>): void {
  const player = findPlayer(g, empire);
  if (askedForStock(g).includes(empire)) {
    g.stock = { ...g.stock, [empire]: whole(answer.stock, MAX_TOKENS, "Your stock") };
    return settle(g);
  }
  const revolt = currentRevolt(g);
  if (revolt?.empire === empire) {
    const gainer = revolt.gains ? findPlayer(g, revolt.gains) : undefined;
    player.cities -= Math.min(player.cities, revolt.cities);
    if (gainer) gainer.cities = Math.min(MAX_CITIES, gainer.cities + revolt.cities);
    player.revolts = (player.revolts ?? 0) + 1;
    revolt.done = true;
    delete g.stock;
    return settle(g);
  }
  const chooser = choosing(g);
  if (chooser?.empire === empire) {
    const open = choicesFor(g, chooser);
    const most = Math.min(victimCount(getCalamity(chooser.id), g.players.length), open.length);
    const chosen = [...new Set(Array.isArray(answer.victims) ? (answer.victims as string[]) : [])];
    if (chosen.some((e) => !open.includes(e))) throw new RuleError("You can't choose that player.");
    if (chosen.length > most) throw new RuleError(`Choose ${most} at most.`);
    chooser.victims = chosen;
    return settle(g);
  }
  const before = currentCalamity(g);
  for (const h of currentHeld(g)) {
    if (!involved(h).includes(empire) || h.done.includes(empire)) continue;
    if (h.empire === empire) {
      if (getCalamity(h.id).movesBack) player.ast = Math.max(1, player.ast - whole(answer.back, 2, "The number of spaces"));
      player.struck = (player.struck ?? 0) + 1;
    }
    h.done.push(empire);
  }
  if (currentCalamity(g) !== before) delete g.stock;
  settle(g);
}

/** Corrects who gains from the current event, or lets it pass. */
export function setBeneficiary(g: GameState, victim: unknown, empire: unknown): void {
  const event = currentRevolt(g) ?? currentHeld(g).find((h) => h.empire === victim);
  if (!event || event.empire !== victim || !isEventStep(g)) throw new RuleError("That isn't being resolved now.");
  if (empire !== null && empire === victim) throw new RuleError("The victim can't be the beneficiary.");
  event.gains = empire === null ? null : findPlayer(g, String(empire)).empire;
  settle(g);
}

/** Ends the calamity or revolt being resolved now, for example because it's canceled. */
export function skipEvent(g: GameState): void {
  const revolt = currentRevolt(g);
  if (revolt) revolt.done = true;
  else
    for (const h of currentHeld(g)) {
      h.gains ??= null;
      h.victims ??= [];
      h.done = involved(h);
    }
  delete g.stock;
  settle(g);
}

/**
 * What one player may see. Calamities stay face down until they're called: in phase 8 others only see how
 * many someone holds, and in phase 9 the major ones come up one at a time.
 */
export function visibleCalamities(g: GameState, empire: string | null) {
  if (!g.calamities) return {};
  const now = currentCalamity(g);
  const last = now ? CALAMITIES.indexOf(now) : g.step === "major" ? CALAMITIES.length : -1;
  const isOpen = (h: Held) => {
    const calamity = getCalamity(h.id);
    if (calamity.kind === "minor") return g.step === "minor" || g.step === "major";
    return CALAMITIES.indexOf(calamity) <= last;
  };
  const faceDown: Record<string, number> = {};
  for (const h of g.calamities) if (!isOpen(h)) faceDown[h.empire] = (faceDown[h.empire] ?? 0) + 1;
  return {
    calamities: g.calamities.filter((h) => h.empire === empire || isOpen(h)),
    discards: (g.discards ?? []).filter((h) => h.empire === empire),
    faceDown,
  };
}
