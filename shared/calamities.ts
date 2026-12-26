/** A civilization advance that changes something, with what it does. */
export interface Effect {
  advance: string;
  text: string;
}

export interface Calamity {
  id: string;
  name: string;
  /** Number of the trade card stack it comes from. */
  stack: number;
  /** Major calamities either can't be traded, or can. */
  kind: "minor" | "fixed" | "tradeable";
  /** Whose trade cards it's in: the West and East share one list, and the Far East has its own. */
  in: ("west" | "far")[];
  /** What happens to the victim. */
  text: string;
  /** Another player gains from it, or is at least safe from it. */
  beneficiary?: "gains" | "safe";
  /** Other players the victim has to choose, and what happens to them. */
  others?: { count: number; text: string; needsCity?: boolean };
  /** The marker on the A.S.T. moves back. */
  movesBack?: boolean;
  west?: Effect[];
  far?: Effect[];
}

const list = (effects: Record<string, string>): Effect[] => Object.entries(effects).map(([advance, text]) => ({ advance, text }));

/**
 * In the order in which they're resolved: by stack, and in each stack the one that can't be traded first.
 * The rulebooks' charts for 12 or more players decide between two in the same place. The app doesn't have
 * those, so it takes the West and East first.
 */
export const CALAMITIES: Calamity[] = [
  { id: "tempest", name: "Tempest", stack: 2, kind: "minor", in: ["west"], text: "Take 2 damage in total from coastal areas you choose, and lose 5 treasury." },
  { id: "monsoon", name: "Monsoon", stack: 2, kind: "minor", in: ["far"], text: "Destroy all your ships, and take 1 damage for each." },
  {
    id: "volcano", name: "Volcanic Eruption", stack: 2, kind: "fixed", in: ["west"],
    text: "If you have a city on a volcano, everything in the areas it touches is destroyed, also other players' units. Otherwise it's an Earthquake: destroy 1 of your cities and reduce 1 city next to it, whoever owns it.",
    west: list({ Engineering: "In an Earthquake, your city is reduced instead of destroyed." }),
  },
  {
    id: "seismic", name: "Seismic Activity", stack: 2, kind: "fixed", in: ["far"],
    text: "Destroy 1 of your cities, with any tokens in its area. You may reduce 1 city of another player next to it.",
    far: list({ "Temple Construction": "Your city is reduced instead of destroyed." }),
  },
  {
    id: "treachery", name: "Treachery", stack: 2, kind: "tradeable", in: ["west"], beneficiary: "gains",
    text: "The beneficiary takes over 1 of your cities, and chooses which.",
    west: list({ Diplomacy: "They take 1 more city." }),
  },
  {
    id: "betrayal", name: "Betrayal", stack: 2, kind: "tradeable", in: ["far"], beneficiary: "gains",
    text: "The beneficiary takes over everything you have in 1 area, and chooses which.",
    far: list({ "Mechanical Clock": "They take 1 more area." }),
  },
  { id: "squandered", name: "Squandered Wealth", stack: 3, kind: "minor", in: ["west"], text: "Lose 10 treasury." },
  { id: "bribery", name: "Bribery", stack: 3, kind: "minor", in: ["far"], text: "Lose half your treasury, rounded up." },
  {
    id: "famine", name: "Famine", stack: 3, kind: "fixed", in: ["west"],
    text: "Take 10 damage.",
    others: { count: 3, text: "Take 5 damage." },
    west: list({ Pottery: "Prevents 5 damage.", Calendar: "Prevents 5 damage.", Agriculture: "5 more damage if you're the main victim." }),
  },
  {
    id: "drought", name: "Drought", stack: 3, kind: "fixed", in: ["far"],
    text: "Reduce 2 of your cities. Then take 5 damage from areas with a printed limit of 1 or 2.",
    others: { count: 3, needsCity: true, text: "Reduce 1 of your cities. Then take 5 damage from areas with a printed limit of 1 or 2." },
    far: list({ "Water Conservation": "Prevents 5 damage, but no city reduction.", "Pound Lock": "1 fewer city, but no less damage." }),
  },
  {
    id: "slaves", name: "Slave Revolt", stack: 3, kind: "tradeable", in: ["west"],
    text: "Check your city support now, at 4 tokens for each city instead of 2. Reduce cities until you have enough.",
    west: list({ Mythology: "1 token less for each city.", Enlightenment: "1 token less for each city.", Mining: "1 token more for each city.", "Cultural Ascendancy": "1 token more for each city." }),
  },
  {
    id: "rebellion", name: "Rebellion", stack: 3, kind: "tradeable", in: ["far"],
    text: "Reduce 1 city if you have 4 or 5, 2 if you have 6 or 7, or 3 if you have 8 or 9.",
    far: list({ Theater: "1 fewer city.", "The Great Wall": "1 more city, even if you have only 1 to 3." }),
  },
  { id: "riots", name: "City Riots", stack: 4, kind: "minor", in: ["west"], text: "Reduce 1 of your cities and lose 5 treasury." },
  { id: "wildfires", name: "Wildfires", stack: 4, kind: "minor", in: ["far"], text: "Take 5 damage. You may pay 1 treasury for each damage to prevent it." },
  {
    id: "flood", name: "Flood", stack: 4, kind: "fixed", in: ["west"],
    text: "Take 15 damage from the flood plain where you have the most. Everyone else on that flood plain takes 5. Cities on black sites are safe. If you're on no flood plain, take 5 damage from coastal areas instead.",
    west: list({ Engineering: "Prevents 5 damage." }),
  },
  {
    id: "river", name: "Raging River", stack: 4, kind: "fixed", in: ["far"],
    text: "Take 10 damage from the river system where you have the most. Everyone else downstream of that damage takes 5.",
    far: list({ "Pound Lock": "Prevents 5 damage.", Horsemanship: "Prevents 5 damage." }),
  },
  {
    id: "superstition", name: "Superstition", stack: 4, kind: "tradeable", in: ["west", "far"], text: "Reduce 3 of your cities.",
    west: list({ Mysticism: "1 fewer city.", Deism: "1 fewer city.", Enlightenment: "1 fewer city.", "Universal Doctrine": "1 more city." }),
    far: list({ "Syllabic Script": "1 fewer city.", Shamanism: "1 fewer city.", "Court Culture": "1 fewer city.", "Peaceful Integration": "1 more city." }),
  },
  { id: "flames", name: "City in Flames", stack: 5, kind: "minor", in: ["west"], text: "Destroy 1 of your cities, or pay 10 treasury to prevent it." },
  { id: "deforestation", name: "Deforestation", stack: 5, kind: "minor", in: ["far"], text: "Reduce 1 of your cities, or pay 5 treasury to prevent it." },
  {
    id: "civilwar", name: "Civil War", stack: 5, kind: "fixed", in: ["west"], beneficiary: "gains",
    text: "Count your units: 1 for each token, 5 for each city. The beneficiary takes over all above 35. You choose which, in whole areas next to each other where possible.",
    west: list({
      Music: "5 fewer.", "Drama and Poetry": "5 fewer.", Democracy: "10 fewer.", Philosophy: "5 more.", Military: "5 more.",
    }),
  },
  {
    id: "splintered", name: "Splintered Empire", stack: 5, kind: "fixed", in: ["far"], beneficiary: "gains",
    text: "The beneficiary takes over 2 units for each city you have. A token counts as 1 and a city as 5. You choose which, in whole areas next to each other.",
    far: list({ Theater: "5 fewer.", Feudalism: "5 fewer.", "Performing Arts": "5 fewer.", "Military Strategy": "5 more.", Gunpowder: "5 more." }),
  },
  {
    id: "barbarians", name: "Barbarian Hordes", stack: 5, kind: "tradeable", in: ["west", "far"], beneficiary: "gains",
    text: "15 barbarians attack one of your cities, a wilderness city if possible. The beneficiary places them, and moves what's above the population limit on to your next area, until nothing is left over.",
    west: list({ Monarchy: "5 fewer barbarians.", Politics: "5 more barbarians.", "Provincial Empire": "5 more barbarians." }),
    far: list({ "Postal System": "5 more barbarians.", "Religious Conversion": "5 more barbarians." }),
  },
  { id: "tribal", name: "Tribal Conflict", stack: 6, kind: "minor", in: ["west"], text: "Take 5 damage." },
  { id: "locusts", name: "Locust Swarm", stack: 6, kind: "minor", in: ["far"], text: "Take 5 damage." },
  {
    id: "cyclone", name: "Cyclone", stack: 6, kind: "fixed", in: ["west"],
    text: "Find the open sea that touches most of your cities. Select 3 of your cities there. Everyone else with cities there selects 2. Reduce them all. Nothing happens if you have no city by an open sea.",
    west: list({ "Trade Empire": "Select 1 more city.", Masonry: "Then spare 1 of them.", Calendar: "Then spare 2 of them." }),
  },
  {
    id: "typhoon", name: "Typhoon", stack: 6, kind: "fixed", in: ["far"],
    text: "Find the open sea that touches most of your cities. Reduce 3 of your cities there. Everyone else with cities there reduces 1. Nothing happens if you have no city by an open sea.",
    far: list({
      "Rigging and Knotting": "1 fewer city if you're the main victim.", Pharmacology: "1 fewer city.",
      "Maritime Dominance": "If you're the main victim, all your cities there are reduced.", "Treasure Voyages": "Your cities are destroyed instead of reduced.",
    }),
  },
  {
    id: "epidemic", name: "Epidemic", stack: 6, kind: "tradeable", in: ["west", "far"], beneficiary: "safe",
    text: "Take 15 damage.",
    others: { count: 2, text: "Take 10 damage." },
    west: list({
      Medicine: "Prevents 5 damage.", Enlightenment: "Prevents 5 damage if you're the main victim.", Anatomy: "Prevents 5 damage if you were chosen.",
      Roadbuilding: "5 more damage if you're the main victim.", "Trade Empire": "5 more damage if you're the main victim.",
    }),
    far: list({
      Pharmacology: "Prevents 5 damage.", "Primal Philosophy": "Prevents 5 damage if you're the main victim.", Alchemy: "Prevents 5 damage if you were chosen.",
      Horsemanship: "5 more damage if you're the main victim.", "Silk Routes": "5 more damage if you're the main victim.",
    }),
  },
  { id: "uprising", name: "Minor Uprising", stack: 7, kind: "minor", in: ["west"], text: "Destroy 1 of your cities." },
  { id: "flashfloods", name: "Flash Floods", stack: 7, kind: "minor", in: ["far"], text: "Take 5 damage in total from areas with a river." },
  {
    id: "tyranny", name: "Tyranny", stack: 7, kind: "fixed", in: ["west"], beneficiary: "gains",
    text: "The beneficiary takes over 15 of your units. A token counts as 1 and a city as 5. They choose which, in whole areas next to each other where possible.",
    west: list({ Sculpture: "5 fewer.", Law: "5 fewer.", Monarchy: "5 more.", "Provincial Empire": "5 more." }),
  },
  {
    id: "intrigue", name: "Intrigue", stack: 7, kind: "fixed", in: ["far"], beneficiary: "gains",
    text: "The beneficiary takes over 2 units for each city you have. A token counts as 1 and a city as 5. They choose which, in whole areas next to each other.",
    far: list({ Alchemy: "5 fewer.", "The Four Arts": "5 fewer.", Feudalism: "5 more.", "Political Influence": "5 more." }),
  },
  {
    id: "disorder", name: "Civil Disorder", stack: 7, kind: "tradeable", in: ["west", "far"], text: "Reduce all but 3 of your cities.",
    west: list({
      Music: "1 fewer city.", "Drama and Poetry": "1 fewer city.", Law: "1 fewer city.", Democracy: "1 fewer city.",
      "Advanced Military": "1 more city.", "Naval Warfare": "1 more city.",
    }),
    far: list({ Literature: "2 fewer cities.", Shamanism: "1 fewer city.", "Spiritual Guidance": "1 fewer city.", "Advanced Tax System": "1 more city." }),
  },
  { id: "banditry", name: "Banditry", stack: 8, kind: "minor", in: ["west"], text: "Discard 2 commodity cards you choose. You may pay 4 treasury for each instead." },
  { id: "disruption", name: "Trade Disruption", stack: 8, kind: "minor", in: ["far"], text: "Discard 2 commodity cards you choose, or pay 5 treasury to prevent it." },
  {
    id: "corruption", name: "Corruption", stack: 8, kind: "fixed", in: ["west"], text: "Discard commodity cards with a total face value of at least 10.",
    west: list({ Law: "5 points fewer.", Coinage: "5 points more.", "Wonder of the World": "5 points more." }),
  },
  {
    id: "extortion", name: "Extortion", stack: 8, kind: "fixed", in: ["far"], text: "Discard commodity cards worth at least 15 points. Sets count at their set value.",
    far: list({ "Paper Money": "5 points fewer.", "Administrative System": "5 points more.", "Court Culture": "5 points more." }),
  },
  {
    id: "iconoclasm", name: "Iconoclasm and Heresy", stack: 8, kind: "tradeable", in: ["west", "far"], beneficiary: "safe",
    text: "Reduce 4 of your cities. Nothing happens if you have no cities.",
    others: { count: 2, needsCity: true, text: "Reduce 1 of your cities." },
    west: list({
      Theology: "3 fewer cities.", Philosophy: "2 fewer cities.", Theocracy: "You may discard 2 commodity cards to keep all your cities.", Monotheism: "1 more city.",
    }),
    far: list({
      "Spiritual Guidance": "1 fewer city.", "Performing Arts": "1 fewer city.", "Syllabic Script": "1 fewer city if you're the main victim.",
      "Movable Type Printing": "1 more city if you're the main victim.", "Esoteric Doctrine": "1 more city if you're the main victim.",
    }),
  },
  { id: "migration", name: "Coastal Migration", stack: 9, kind: "minor", in: ["west"], text: "Destroy 1 of your coastal cities and lose 5 treasury." },
  { id: "anarchy", name: "Anarchy", stack: 9, kind: "minor", in: ["far"], text: "Pick an area where you have the most tokens. Barbarians replace all your tokens there." },
  {
    id: "regression", name: "Regression", stack: 9, kind: "fixed", in: ["west", "far"], movesBack: true,
    text: "Your marker on the A.S.T. moves back 1 space. You can still move forward this turn.",
    west: list({ Library: "1 space less.", Enlightenment: "You may destroy 2 cities for each space to stay, inland ones if possible.", Fundamentalism: "1 space more." }),
    far: list({ Standardization: "Your marker stays.", "Spiritual Guidance": "Your marker stays if anyone in your block is ahead of you." }),
  },
  {
    id: "piracy", name: "Piracy", stack: 9, kind: "tradeable", in: ["west"], beneficiary: "gains",
    text: "Pirates take 2 of your coastal cities. The beneficiary chooses them. Nothing happens if you have no coastal city.",
    others: { count: 2, needsCity: true, text: "Pirates take 1 of your coastal cities. The victim chooses it." },
    west: list({ "Naval Warfare": "1 fewer city, and nobody can choose you.", Cartography: "1 more city if you're the main victim." }),
  },
  {
    id: "invasion", name: "Pirate Invasion", stack: 9, kind: "tradeable", in: ["far"], beneficiary: "gains",
    text: "Pirates take 2 of your cities, or 3 if you have a city by a pirate ship. The beneficiary chooses, from areas with a river or a pirate ship first, and then from the coast.",
    others: { count: 2, needsCity: true, text: "Pirates take 1 of your cities by a river or a pirate ship, or else on the coast. The victim chooses it." },
    far: list({ "Military Strategy": "1 fewer city, and nobody can choose you.", "The Pinnacle Temple": "1 more city if you're the main victim." }),
  },
];

export function getCalamity(id: string): Calamity {
  const calamity = CALAMITIES.find((c) => c.id === id);
  if (!calamity) throw new Error(`Unknown calamity ${id}`);
  return calamity;
}

/** Minor calamities are left out of small games, and of games with 12 to 14 players. */
export const usesMinor = (players: number) => (players >= 9 && players <= 11) || players >= 15;

export interface Limits {
  total: number;
  major: number;
  tradeable: number;
}

/**
 * How many calamities a player can keep. With the Far East and 15 or more players, the Silk Road's rules
 * limit tradeable majors to 2. The text there can be read in two ways; its example only works with 3 in total.
 */
export function calamityLimits(players: number, farEast: boolean): Limits {
  if (!usesMinor(players)) return { total: 2, major: 2, tradeable: 2 };
  return players >= 15 && farEast ? { total: 3, major: 3, tradeable: 2 } : { total: 3, major: 2, tradeable: 2 };
}

export function overLimit(ids: string[], limits: Limits): boolean {
  const major = ids.map(getCalamity).filter((c) => c.kind !== "minor");
  return ids.length > limits.total || major.length > limits.major || major.filter((c) => c.kind === "tradeable").length > limits.tradeable;
}

/** With 3 or 4 players, only one other player is chosen. */
export const victimCount = (calamity: Calamity, players: number) => (calamity.others ? (players <= 4 ? 1 : calamity.others.count) : 0);

