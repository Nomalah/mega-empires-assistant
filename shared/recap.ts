import { lastSpace, type Config, type GameState } from "./game.ts";
import { ERAS, trackOf } from "./data.ts";

export interface Award {
  title: string;
  /** Who earned it. Several when they're tied. */
  empires: string[];
  value: string;
}

/** What each row of a player's record holds. */
export const CHARTS = [
  { name: "Cities", column: 2 },
  { name: "Population", column: 0 },
  { name: "Spaces on the A.S.T.", column: 3 },
] as const;

/** One value for each turn. A turn the host skipped through still has a row, so there are no gaps. */
export const series = (g: GameState, empire: string, column: number): number[] => (g.record?.[empire] ?? []).map((row) => row?.[column] ?? 0);

/** Cities a player lost to attacks, calamities, abilities and a lack of support. */
export function citiesLost(g: GameState, empire: string): number {
  const rows = (g.record?.[empire] ?? []).filter(Boolean);
  return rows.reduce((sum, [, built, end], i) => sum + Math.max(0, built! - end!) + Math.max(0, (rows[i - 1]?.[2] ?? 0) - built!), 0);
}

export function awards(g: GameState): Award[] {
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const best = (title: string, valueOf: (empire: string) => number, text: (n: number) => string): Award => {
    const values = g.players.map((p) => ({ empire: p.empire, value: valueOf(p.empire) }));
    const top = Math.max(...values.map((v) => v.value));
    return { title, empires: top > 0 ? values.filter((v) => v.value === top).map((v) => v.empire) : [], value: text(top) };
  };
  const most = (empire: string, columns: number[]) => Math.max(0, ...columns.flatMap((c) => series(g, empire, c)));
  const player = (empire: string) => g.players.find((p) => p.empire === empire)!;
  return [
    best("Most cities at once", (e) => most(e, [1, 2]), (n) => count(n, "city", "cities")),
    best("Largest population", (e) => most(e, [0]), (n) => count(n, "token", "tokens")),
    best("Most cities lost", (e) => citiesLost(g, e), (n) => count(n, "city", "cities")),
    best("Most calamities", (e) => player(e).struck ?? 0, (n) => count(n, "calamity", "calamities")),
    best("Most tax revolts", (e) => player(e).revolts ?? 0, (n) => count(n, "revolt", "revolts")),
  ].filter((a) => a.empires.length > 0);
}

export interface Pace {
  /** Seconds in this turn so far. */
  turn: number;
  /** Average of the last three finished turns. */
  average: number | null;
  /** Each phase's last finished time and average. */
  phases: { last: number | null; average: number | null }[];
  /** Turns until the game can end, with this one, if the leader never has to wait. */
  turnsLeft: number;
  /** When it can end at this pace. */
  endsAt: number | null;
}

export function paceOf(g: GameState, config: Config, now: number): Pace {
  const times = g.times ?? [];
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const mean = (list: number[]) => (list.length > 0 ? sum(list) / list.length : null);
  const finished = times.slice(0, g.turn - 1).filter(Boolean);
  const average = mean(finished.slice(-3).map(sum));
  const running = Math.max(0, ((g.break?.since ?? now) - g.phaseStartedAt) / 1000);
  const turn = sum(times[g.turn - 1] ?? []) + running;
  // The expert game lasts one more turn once someone is in the last age.
  const steps = g.players.map((p) => (config.expert ? Math.max(0, trackOf(p.empire, true).starts[ERAS.length - 1]! - p.ast) + 1 : Math.max(1, lastSpace(p.empire, config) - p.ast)));
  const turnsLeft = Math.min(...steps);
  return {
    turn,
    average,
    phases: Array.from({ length: 13 }, (_, i) => {
      const own = times.map((row) => row?.[i] ?? 0).filter((s) => s > 0);
      return { last: own.at(-1) ?? null, average: mean(own) };
    }),
    turnsLeft,
    endsAt: average === null ? null : now + (Math.max(0, average - turn) + average * (turnsLeft - 1)) * 1000,
  };
}
