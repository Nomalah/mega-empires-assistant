import { EMPIRES, empiresIn, type SetId } from "./data.ts";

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
  feNorth: { 4: "ming mongol song heian" },
  feSouth: { 4: "khmer daiviet srivijaya majapahit" },
  "west+east+feNorth+feSouth+silk": {
    // The published map cuts off Srivijaya's label, but no other empire fits the count.
    21: "hellas hatti minoa assyria egypt parthia babylon kushan persia indus saba dravidia maurya zhangzhung ming song tang tibet daiviet khmer srivijaya",
  },
};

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
  const names = find(sets)?.split(" ") ?? find(withoutSilk)?.split(" ");
  if (names) return { empires: EMPIRES.map((e) => e.id).filter((id) => names.includes(id)), official: true };
  const rest = empiresIn(withoutSilk).map((e) => e.id);
  if (players === rest.length) return { empires: rest, official: true };
  return { empires: all, official: false };
}
