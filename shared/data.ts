export type SetId = "west" | "east" | "feNorth" | "feSouth" | "silk";

export const SETS: { id: SetId; name: string }[] = [
  { id: "west", name: "The West" },
  { id: "east", name: "The East" },
  { id: "feNorth", name: "The Far East: North" },
  { id: "feSouth", name: "The Far East: South" },
  { id: "silk", name: "The Silk Road" },
];

export interface Empire {
  id: string;
  name: string;
  set: SetId;
}

/**
 * Listed in A.S.T.-Ranking order, which breaks census ties.
 * The first 18 follow the printed numbers (#1 to #18). The Far East and Silk Road rulebooks were not
 * public when this was written, so those 12 are only listed by set. Hosts can reorder them in setup.
 */
export const EMPIRES: Empire[] = [
  { id: "minoa", name: "Minoa", set: "west" },
  { id: "saba", name: "Saba", set: "east" },
  { id: "assyria", name: "Assyria", set: "west" },
  { id: "maurya", name: "Maurya", set: "east" },
  { id: "celt", name: "Celt", set: "west" },
  { id: "babylon", name: "Babylon", set: "east" },
  { id: "carthage", name: "Carthage", set: "west" },
  { id: "dravidia", name: "Dravidia", set: "east" },
  { id: "hatti", name: "Hatti", set: "west" },
  { id: "kushan", name: "Kushan", set: "east" },
  { id: "rome", name: "Rome", set: "west" },
  { id: "persia", name: "Persia", set: "east" },
  { id: "iberia", name: "Iberia", set: "west" },
  { id: "nubia", name: "Nubia", set: "east" },
  { id: "hellas", name: "Hellas", set: "west" },
  { id: "indus", name: "Indus", set: "east" },
  { id: "egypt", name: "Egypt", set: "west" },
  { id: "parthia", name: "Parthia", set: "east" },
  { id: "heian", name: "Heian", set: "feNorth" },
  { id: "ming", name: "Ming", set: "feNorth" },
  { id: "mongol", name: "Mongol", set: "feNorth" },
  { id: "song", name: "Song", set: "feNorth" },
  { id: "tang", name: "Tang", set: "feNorth" },
  { id: "daiviet", name: "Đại Việt", set: "feSouth" },
  { id: "khmer", name: "Khmer", set: "feSouth" },
  { id: "majapahit", name: "Majapahit", set: "feSouth" },
  { id: "srivijaya", name: "Srivijaya", set: "feSouth" },
  { id: "sulawesi", name: "Sulawesi", set: "feSouth" },
  { id: "tibet", name: "Tibet", set: "silk" },
  { id: "zhangzhung", name: "Zhangzhung", set: "silk" },
];

export type Input = "census" | "cities" | "ast";

export interface Phase {
  name: string;
  todo: string;
  input?: Input;
  /** Whether players confirm this phase by default. Otherwise the host moves it on. */
  confirm: boolean;
}

export const PHASES: Phase[] = [
  { name: "Tax Collection", todo: "Move 2 tokens from stock to treasury for each city.", confirm: true },
  {
    name: "Population Expansion",
    todo: "Expand your population, then count your tokens on the board. Leave out cities and ships.",
    input: "census",
    confirm: true,
  },
  { name: "Movement", todo: "Build or maintain ships, then move your tokens.", confirm: true },
  { name: "Conflict", todo: "Resolve your token conflicts, then your city attacks.", confirm: true },
  {
    name: "City Construction",
    todo: "Build cities, remove surplus population and check city support. Then count your cities.",
    input: "cities",
    confirm: true,
  },
  { name: "Trade Cards", todo: "Take one trade card for each city.", confirm: false },
  { name: "Trade", todo: "Trade with other players. Confirm when you have finished trading.", confirm: true },
  { name: "Calamity Selection", todo: "Work out which calamities you keep.", confirm: false },
  { name: "Calamity Resolution", todo: "Calamities are resolved in order.", confirm: false },
  { name: "Special Abilities", todo: "Use any special abilities you have.", confirm: true },
  {
    name: "City Support",
    todo: "Remove surplus population and check city support. Then count your cities again.",
    input: "cities",
    confirm: true,
  },
  { name: "Civilization Advances", todo: "Buy your civilization advances.", confirm: true },
  { name: "A.S.T.", todo: "Check whether your marker moves.", input: "ast", confirm: true },
];

export interface Era {
  name: string;
  short: string;
  basic: { cities: number; also?: string };
  expert: { cities: number; also?: string };
}

export const ERAS: Era[] = [
  { name: "Stone Age", short: "Stone", basic: { cities: 0 }, expert: { cities: 0 } },
  { name: "Early Bronze Age", short: "Early Bronze", basic: { cities: 2 }, expert: { cities: 3 } },
  {
    name: "Middle Bronze Age",
    short: "Middle Bronze",
    basic: { cities: 3, also: "3 advances" },
    expert: { cities: 3, also: "5 victory points in advances" },
  },
  {
    name: "Late Bronze Age",
    short: "Late Bronze",
    basic: { cities: 3, also: "3 advances costing 100 or more" },
    expert: { cities: 4, also: "12 advances" },
  },
  {
    name: "Early Iron Age",
    short: "Early Iron",
    basic: { cities: 4, also: "2 advances costing 200 or more" },
    expert: { cities: 5, also: "10 advances costing under 100 and 38 victory points in advances" },
  },
  {
    name: "Late Iron Age",
    short: "Late Iron",
    basic: { cities: 5, also: "3 advances costing 200 or more" },
    expert: { cities: 6, also: "17 advances costing under 100 and 56 victory points in advances" },
  },
];

/** First space of each era. A placeholder to be checked against the printed board; editable in setup. */
export const DEFAULT_ERA_STARTS = [1, 5, 8, 11, 14, 16];

export const MAX_TOKENS = 55;
export const MAX_CITIES = 9;
