import { EMPIRES, empiresIn, getEmpire, type SetId } from "./data.ts";

const ALL_SETS_24 =
  "hellas hatti minoa assyria egypt babylon rome carthage parthia kushan persia indus saba dravidia maurya zhangzhung ming song tang tibet daiviet khmer srivijaya majapahit";
const BASE_13 = "hellas hatti minoa assyria egypt parthia babylon persia saba nubia rome carthage iberia";

/** Which empires the rulebooks put in play, by sets and then by player count. */
const PUBLISHED: Record<string, Record<number, string>> = {
  west: {
    3: "hellas minoa hatti",
    4: "hellas minoa hatti assyria",
    5: "hellas hatti minoa assyria egypt",
    6: "iberia rome carthage hellas hatti minoa",
    7: "rome carthage hellas hatti minoa assyria egypt",
    8: "rome carthage hellas hatti minoa assyria egypt iberia",
  },
  east: {
    3: "indus kushan parthia",
    4: "indus kushan parthia persia",
    5: "parthia persia babylon saba nubia",
    6: "kushan parthia indus persia babylon saba",
    7: "kushan parthia indus persia babylon saba nubia",
    8: "parthia kushan maurya indus dravidia persia babylon saba",
  },
  "west+east": {
    10: "hellas hatti minoa assyria egypt parthia babylon persia saba nubia",
    11: "assyria egypt parthia kushan maurya indus dravidia persia babylon saba nubia",
    12: BASE_13.replace(" iberia", ""),
    13: BASE_13,
    14: `${BASE_13} celt`,
    15: `${BASE_13} kushan indus`,
    16: `${BASE_13} kushan indus celt`,
    17: `${BASE_13} kushan indus maurya dravidia`,
  },
  "west+east+silk": { 19: `${BASE_13} celt kushan indus maurya dravidia zhangzhung` },
  "east+silk": { 10: "parthia kushan maurya indus dravidia persia babylon saba nubia zhangzhung" },
  feNorth: { 3: "mongol ming heian", 4: "mongol ming heian song" },
  feSouth: { 3: "daiviet khmer srivijaya", 4: "daiviet khmer srivijaya majapahit" },
  "feNorth+feSouth": {
    6: "ming song tang daiviet khmer srivijaya",
    7: "mongol heian ming song tang daiviet khmer",
    8: "mongol ming song tang daiviet khmer srivijaya majapahit",
    9: "mongol heian ming song tang daiviet khmer srivijaya majapahit",
  },
  "east+feNorth+feSouth+silk": adding(
    12,
    "parthia kushan maurya indus dravidia zhangzhung song tang tibet daiviet khmer srivijaya",
    ["ming", "persia", "majapahit", "babylon", "mongol", "saba", "heian", "nubia"],
  ),
  "west+east+feNorth+feSouth+silk": {
    ...adding(
      21,
      "hellas hatti minoa assyria egypt parthia babylon kushan persia indus saba dravidia maurya zhangzhung ming song tang tibet daiviet khmer srivijaya",
      ["majapahit"],
    ),
    23: `${ALL_SETS_24.replace(" rome carthage", "")} nubia`,
    24: ALL_SETS_24,
    ...adding(25, `${ALL_SETS_24} mongol`, ["nubia", "celt", "heian", "iberia"]),
  },
};

/** Setups that each put one more empire in play than the one before. */
function adding(first: number, empires: string, more: string[]): Record<number, string> {
  return Object.fromEntries([empires, ...more].map((_, i) => [first + i, [empires, ...more.slice(0, i)].join(" ")]));
}

export interface Setup {
  empires: string[];
  /** False when the rulebooks have no setup for this many players, and the host decides. */
  official: boolean;
}

/** The empires in play for this many players. Without an official setup, every empire in the sets is open. */
export function setupFor(sets: SetId[], players: number): Setup {
  const all = empiresIn(sets).map((e) => e.id);
  if (players === all.length) return { empires: all, official: true };
  const find = (list: SetId[]) => PUBLISHED[list.join("+")]?.[players];
  const withoutSilk = sets.filter((s) => s !== "silk");
  // The Silk Road only matters once there are more players than the other sets hold.
  // Up to 20 players, the Silk Road's setups leave the West in the box.
  const withoutWest = sets.filter((s) => s !== "west");
  const names = (find(sets) ?? find(withoutSilk) ?? (sets.length === 5 ? find(withoutWest) : undefined))?.split(" ");
  if (names) return { empires: EMPIRES.map((e) => e.id).filter((id) => names.includes(id)), official: true };
  const rest = empiresIn(withoutSilk).map((e) => e.id);
  if (players === rest.length) return { empires: rest, official: true };
  return { empires: all, official: false };
}

export type Block = "West" | "East" | "Far East";

/**
 * With 12 or more players, each empire belongs to a block with its own trade cards and city count.
 * The rulebooks move a few empires to another block at some player counts. Empty in smaller games.
 */
export function blocksOf(empires: string[]): Map<string, Block> {
  const count = empires.length;
  if (count < 12) return new Map();
  const sets = new Set(empires.map((id) => getEmpire(id).set));
  const moved: Record<string, Block> = {};
  if (sets.has("feNorth") || sets.has("feSouth")) {
    if (sets.has("west")) {
      moved.babylon = "West";
      if (count <= 22) moved.parthia = "West";
      if (count === 23) moved.nubia = "West";
      if (count === 30) moved.tibet = "East";
    }
  } else {
    moved.tibet = "East";
    if (count <= 16) moved.assyria = "East";
    if (count === 13 || count === 14) moved.egypt = "East";
    if (count === 20) moved.nubia = "West";
  }
  const usual = (id: string): Block => {
    const { set } = getEmpire(id);
    return set === "west" ? "West" : set === "east" || id === "zhangzhung" ? "East" : "Far East";
  };
  return new Map(empires.map((id) => [id, moved[id] ?? usual(id)]));
}
