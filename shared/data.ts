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
  /** Number on the A.S.T. The Far East reuses some of the West and East numbers. */
  ast: number;
  /** Color of the empire's tokens. */
  color: string;
}

// The numbers and colors come from Megatracker (see the README).
const LIST: Empire[] = [
  { id: "minoa", name: "Minoa", set: "west", ast: 1, color: "#a8cf55" },
  { id: "saba", name: "Saba", set: "east", ast: 2, color: "#f36a2d" },
  { id: "assyria", name: "Assyria", set: "west", ast: 3, color: "#1ccbf2" },
  { id: "maurya", name: "Maurya", set: "east", ast: 4, color: "#eb212b" },
  { id: "celt", name: "Celt", set: "west", ast: 5, color: "#35b659" },
  { id: "babylon", name: "Babylon", set: "east", ast: 6, color: "#808182" },
  { id: "carthage", name: "Carthage", set: "west", ast: 7, color: "#fb9036" },
  { id: "dravidia", name: "Dravidia", set: "east", ast: 8, color: "#2e3591" },
  { id: "hatti", name: "Hatti", set: "west", ast: 9, color: "#f586b6" },
  { id: "kushan", name: "Kushan", set: "east", ast: 10, color: "#5b0c10" },
  { id: "rome", name: "Rome", set: "west", ast: 11, color: "#eb0585" },
  { id: "persia", name: "Persia", set: "east", ast: 12, color: "#912d91" },
  { id: "iberia", name: "Iberia", set: "west", ast: 13, color: "#d5d5d6" },
  { id: "nubia", name: "Nubia", set: "east", ast: 14, color: "#00a69b" },
  { id: "hellas", name: "Hellas", set: "west", ast: 15, color: "#f9ed45" },
  { id: "indus", name: "Indus", set: "east", ast: 16, color: "#008f48" },
  { id: "egypt", name: "Egypt", set: "west", ast: 17, color: "#fddec2" },
  { id: "parthia", name: "Parthia", set: "east", ast: 18, color: "#575622" },
  { id: "mongol", name: "Mongol", set: "feNorth", ast: 1, color: "#498852" },
  { id: "majapahit", name: "Majapahit", set: "feSouth", ast: 3, color: "#dea9bf" },
  { id: "heian", name: "Heian", set: "feNorth", ast: 5, color: "#81588f" },
  { id: "daiviet", name: "Đại Việt", set: "feSouth", ast: 7, color: "#ecaa54" },
  { id: "ming", name: "Ming", set: "feNorth", ast: 9, color: "#e8cb53" },
  { id: "srivijaya", name: "Srivijaya", set: "feSouth", ast: 11, color: "#9dcbd7" },
  { id: "tang", name: "Tang", set: "feNorth", ast: 13, color: "#d74987" },
  { id: "khmer", name: "Khmer", set: "feSouth", ast: 15, color: "#f6e4ad" },
  { id: "song", name: "Song", set: "feNorth", ast: 17, color: "#5da3d8" },
  { id: "sulawesi", name: "Sulawesi", set: "feSouth", ast: 19, color: "#a7c07c" },
  { id: "zhangzhung", name: "Zhangzhung", set: "silk", ast: 20, color: "#346f92" },
  { id: "tibet", name: "Tibet", set: "silk", ast: 21, color: "#828385" },
];

const isFarEast = (e: Empire) => e.set !== "west" && e.set !== "east";

/** In A.S.T.-Ranking order. Where a number repeats, the West or East empire goes first. */
export const EMPIRES = LIST.toSorted((a, b) => a.ast - b.ast || Number(isFarEast(a)) - Number(isFarEast(b)));

/** The number on an empire's marker. The Far East's have a dot, because the West and East use the same numbers. */
export const markerNumber = (id: string) => {
  const e = getEmpire(id);
  return isFarEast(e) ? `${e.ast}.` : `${e.ast}`;
};

export function getEmpire(id: string): Empire {
  const empire = EMPIRES.find((e) => e.id === id);
  if (!empire) throw new Error(`Unknown empire ${id}`);
  return empire;
}

/** The empires these sets offer. Zhangzhung only plays when the West or the East does. */
export const empiresIn = (sets: SetId[]) =>
  EMPIRES.filter((e) => sets.includes(e.set) && (e.id !== "zhangzhung" || sets.includes("west") || sets.includes("east")));

export interface Track {
  /** First space of each of the six ages. Markers start on space 1. */
  starts: number[];
  /** Reaching this space ends the game. */
  last: number;
}

/** Each row of the A.S.T. has its own age lengths. */
const LONG_START_EXPERT = ["minoa", "mongol", "saba", "majapahit", "heian", "kushan", "iberia", "sulawesi"];

export function trackOf(id: string, expert: boolean): Track {
  if (expert)
    return { starts: LONG_START_EXPERT.includes(id) ? [1, 7, 9, 12, 15, 16] : [1, 6, 9, 12, 15, 16], last: 17 };
  if (["minoa", "saba", "majapahit", "sulawesi"].includes(id)) return { starts: [1, 7, 10, 12, 15, 16], last: 16 };
  if (["celt", "carthage", "iberia", "parthia", "mongol"].includes(id)) return { starts: [1, 6, 10, 12, 15, 16], last: 16 };
  return { starts: [1, 6, 9, 12, 15, 16], last: 16 };
}

/** The Far East has 15 advances costing under 100, where the West and East have 17. */
export const cheapAdvances = (id: string) => (isFarEast(getEmpire(id)) ? 15 : 17);

export type Input = "census" | "cities" | "calamities" | "ast";

export interface Phase {
  name: string;
  todo: string;
  /** The rulebook's names for the lettered parts of the phase. */
  steps?: string[];
  /** The same in the Far East's rulebooks, which add steps to two phases. */
  farSteps?: string[];
  input?: Input;
  /** Whether players confirm this phase by default. Otherwise the host moves it on. */
  confirm: boolean;
}

export const PHASES: Phase[] = [
  { name: "Tax Collection", steps: ["Tax Collection", "Tax Revolts"], todo: "Move 2 tokens from stock to treasury for each city.", confirm: true },
  {
    name: "Population Expansion",
    steps: ["Population Expansion", "Census"],
    todo: "Expand your population, then count your tokens on the board. Leave out cities and ships.",
    input: "census",
    confirm: true,
  },
  { name: "Movement", farSteps: ["Movement of Player Tokens", "Movement of Pirate Ships"], todo: "Build or maintain ships, then move your tokens.", confirm: true },
  { name: "Conflict", steps: ["Token Conflicts", "City Attacks"], todo: "Resolve your token conflicts, then your city attacks.", confirm: true },
  {
    name: "City Construction",
    steps: ["City Construction", "Remove Surplus Population", "Check for City Support"],
    todo: "Build cities, remove surplus population and check city support. Then count your cities.",
    input: "cities",
    confirm: true,
  },
  { name: "Trade Cards", steps: ["Deal Trade Cards", "Additional Purchases"], todo: "Take one trade card for each city.", confirm: true },
  { name: "Trade", todo: "Trade with other players until the time is up.", confirm: false },
  { name: "Calamity Selection", todo: "Enter the calamities in your hand.", input: "calamities", confirm: true },
  { name: "Calamity Resolution", steps: ["Minor Calamities", "Major Calamities"], todo: "Calamities are resolved in order.", confirm: true },
  { name: "Special Abilities", todo: "Use any special abilities you have.", confirm: true },
  {
    name: "Surplus & City Support",
    todo: "Fight out any conflicts, remove surplus population and check city support. Then count your cities again.",
    input: "cities",
    confirm: true,
  },
  { name: "Civilization Advances", steps: ["Civilization Advances Acquisition", "Discard Excess Trade Cards"], todo: "Buy your civilization advances.", confirm: true },
  { name: "A.S.T.", steps: ["Move Succession Markers", "Return Trade Cards to Stacks", "Determine Victory"], farSteps: ["Move Empire Markers", "Resolve Events", "Return Trade Cards", "Determine Victory"], todo: "Markers move by themselves. You're only asked about your civilization advances.", input: "ast", confirm: true },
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
    expert: { cities: 6, also: "all {cheap} advances costing under 100 and 56 victory points in advances" },
  },
];

export const MAX_TOKENS = 55;
export const MAX_CITIES = 9;
