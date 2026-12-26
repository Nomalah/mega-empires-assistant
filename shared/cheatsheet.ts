import { CALAMITIES } from "./calamities.ts";

/** Which civilization advances someone can buy: those of the West and East, or those of the Far East. */
export type Family = "west" | "far";

/** A short summary of each phase, in our own words. {hand} becomes the hand limit. */
export const RULES: { text: string[]; far?: string[] }[] = [
  {
    text: [
      "Move 2 tokens from stock to treasury for each of your cities. You can't skip this.",
      "If your stock is too small, move all of it. Each city you couldn't fully pay for revolts.",
      "Revolting cities go to the player with the most cities in stock, then the most tokens in stock. Players with a revolt of their own don't count. With 12 or more players and the Far East or The Silk Road, it has to be someone in your block.",
      "That player chooses the cities. If they run out of cities in stock, pirates take the rest.",
    ],
  },
  {
    text: [
      "Add 1 token to each area where you have 1, and 2 tokens to each area where you have 2 or more.",
      "If your stock runs short, you choose where the tokens go. You can't add fewer than you have.",
      "Then count your tokens on the board, without cities and ships. It's quicker to count stock and treasury and take that from 55.",
    ],
  },
  {
    text: [
      "The highest census moves first. Everyone can move at the same time, unless someone wants to wait for their turn.",
      "A token moves 1 area over land, or goes by ship, not both.",
      "A new ship costs 2, from tokens on the board, treasury or one of each. You can build up to 4 each turn.",
      "Keeping an older ship costs 1 token or 1 treasury. Remove ships you don't pay for.",
      "Ships move up to 4 areas, carry up to 5 tokens and can't cross open sea.",
      "For a city next phase you need 6 tokens on a city site, or 12 elsewhere. To attack a city you need 7.",
    ],
    far: [
      "Tokens that start by a river can move 2 areas downstream.",
      "To enter a coast with a pirate ship, put down a commodity card. The highest card at each pirate ship moves that ship, up to the card's value, and adds that many barbarians where it stops.",
      "For each card you paid, draw one from a stack up to half its value.",
    ],
  },
  {
    text: [
      "First fight between tokens, where an area is over its limit or has another player's city in it. The player with the fewest tokens there removes 1, then the next, until the area is within its limit or only one player is left. With equal numbers, both remove 1 at the same time.",
      "Then city attacks. You need 7 tokens. The city becomes 6 tokens, or what's left in stock, and those fight on.",
      "After a successful attack you may draw a random card from the defender, and take up to 3 treasury from stock.",
      "With fewer than 7 tokens the city is safe. Your tokens stay until surplus population is removed.",
    ],
  },
  {
    text: [
      "Build a city with 6 tokens on a city site, or with 12 elsewhere. Not where the printed limit is 0. You can have 9 cities.",
      "Remove tokens above each area's limit, and all tokens in areas with a city.",
      "You need 2 tokens on the board for each city. If you're short, reduce a city: replace it with tokens up to the area's limit, and check again. Cities built this turn go first.",
    ],
  },
  {
    text: [
      "If nobody has a city, go straight to phase 13.",
      "Fewest cities first, ties by A.S.T. number. You get 1 card from each stack, from stack 1 up to your number of cities.",
      "If a stack is empty, you get a Water card.",
      "Then, in the same order, you can buy cards from stack 9 for 15 treasury each. You may look at one before you buy the next.",
      "You can't hide how many cards you hold, and nobody may count a stack.",
    ],
  },
  {
    text: [
      "A trade has at least 3 cards from each side. The numbers don't have to match.",
      "Both say how many cards they give, and truthfully name 2 of them. Anything else you name can be a lie.",
      "Never mention calamities. You can pass on the ones that are tradeable.",
      "Only cards can be traded. Promises about anything else don't bind anyone.",
      "When time is up, finish the deal you're in, but don't start a new one.",
    ],
  },
  {
    text: [
      "Put your calamities face down in front of you. Everyone sees how many you have, but not which.",
      "With 12 or more players, first discard doubles with the same name. Keep the one from your own block.",
      "If you're over the limit, discard at random until you aren't.",
      "The limit is 2 calamities with up to 8 players and with 12 to 14. Otherwise it's 3, with at most 2 major ones.",
      "With 15 or more players and the Far East in play, the limit is 3, with at most 2 tradeable major ones.",
    ],
  },
  {
    text: [
      "First all minor calamities, at the same time. Advances don't change them.",
      "Then the major ones by stack number. In each stack, the one that can't be traded comes first.",
      "Damage: a token counts as 1 and a city as 5. If you replace a city with tokens, those count against its 5.",
      "Destroy a city: put it back in stock. Reduce a city: replace it with tokens up to the area's limit.",
      "If you have too little to lose, lose what you have.",
      "The beneficiary is whoever traded the card to you. If nobody did, it's the player with the most cities in stock, then the most tokens in stock.",
      "For a calamity that can't be traded, everyone involved is from your own block.",
      "Don't check conflicts, limits or city support now.",
    ],
  },
  {
    text: [
      "Use the special abilities on your civilization advances, or don't. Each one is all or nothing.",
      "The player furthest on the A.S.T. goes first. You choose the order of your own abilities.",
      "Don't check conflicts, limits or city support now.",
    ],
  },
  {
    text: [
      "Fight out any conflicts, as in phase 4.",
      "Remove tokens above each area's limit.",
      "Check city support: 2 tokens on the board for each city. Reduce cities until you have enough.",
    ],
  },
  {
    text: [
      "Pay with sets of cards and treasury, where each treasury token is worth 1. A set is worth its face value × the number of cards × the number of cards.",
      "Your credits lower the price. For an advance with two colors, only the better color counts. Credits from this turn count from the next turn.",
      "You get no change for cards.",
      "Order matters only if someone wants to wait. Then the player furthest on the A.S.T. goes first.",
      "At the end you can keep {hand} commodity cards.",
    ],
  },
  {
    text: [
      "Your marker moves 1 space if you meet the needs of the age it enters or is in.",
      "Without cities it stays, and in the expert game it goes back 1. Neither happens in the Stone Age.",
      "Put used cards back under their stacks: shuffle them, but keep the calamity that can't be traded at the very bottom.",
      "When the game ends, you score 1 for each city, 1, 3 or 6 for each advance, 5 for each A.S.T. space, and 5 if you're the only one in your block to have reached the last age.",
    ],
    far: [
      "If the turn marker lands on an event token, flip it and do what it says.",
      "Pirate Incursion comes as turn 6 begins. The lowest census goes first. You move a pirate ship 1 step, to a coast with a player's tokens or city if possible. Each ship moves only once.",
    ],
  },
];

export interface PhaseEffect {
  /** Index in PHASES. */
  phase: number;
  /** Letter of the step, where it only matters in one. */
  step?: number;
  advance: string;
  text: string;
}

type Row = [advance: string, text: string, step?: number];
const rows = (phases: Record<number, Row[]>): PhaseEffect[] =>
  Object.entries(phases).flatMap(([phase, list]) =>
    list.map(([advance, text, step]) => ({ phase: Number(phase) - 1, advance, text, ...(step !== undefined && { step }) })),
  );

const A = 0, B = 1, C = 2;

/** Every civilization advance that changes something in a phase. What they do to calamities is in calamities.ts. */
export const ADVANCES: Record<Family, PhaseEffect[]> = {
  west: rows({
    1: [
      ["Coinage", "You may collect 1 token more or less for each city.", A],
      ["Monarchy", "You may collect 1 token more for each city, also on top of Coinage.", A],
      ["Democracy", "Your cities don't revolt if you can't pay.", B],
    ],
    2: [["Public Works", "A token in an area with your city expands as usual.", A]],
    3: [
      ["Military", "You move after everyone else. You may also enter areas with cities that Diplomacy protects."],
      ["Roadbuilding", "Your tokens may move 2 areas over land, unless the first step causes a conflict."],
      ["Cloth Making", "Your ships move up to 5 areas."],
      ["Astronavigation", "Your ships may cross open sea, but not stop there."],
      ["Naval Warfare", "Your ships carry up to 6 tokens."],
      ["Diplomacy", "Others can't move into areas with your cities, unless they have Diplomacy, Military or Gunpowder."],
      ["Cultural Ascendancy", "Others can't start a conflict where you have units, unless they have Cultural Ascendancy, Advanced Military or Gunpowder."],
      ["Advanced Military", "You may start conflicts where Cultural Ascendancy protects others."],
    ],
    4: [
      ["Metalworking", "Each round, everyone without Metalworking removes a token before you do.", A],
      ["Advanced Military", "You may remove tokens from areas next to the conflict over land instead.", A],
      ["Naval Warfare", "You may remove ships from the area instead of tokens.", A],
      ["Agriculture", "Areas with a printed limit of 0, 1 or 2 hold 1 more token for you, once you're alone there.", A],
      ["Engineering", "You attack cities with 6 tokens, and they become 5. Attacks on your cities need 8, and your city becomes 7. No effect between two holders, or against Gunpowder.", B],
    ],
    5: [
      ["Architecture", "Once a turn, you may pay up to half the tokens for one city from treasury.", A],
      ["Urbanism", "Once a turn, up to 4 tokens for a wilderness city may come from areas next to it over land.", A],
      ["Agriculture", "Areas with a printed limit of 0, 1 or 2 hold 1 more token if only you are there.", B],
      ["Public Works", "Each area with your city may keep 1 of your tokens.", B],
      ["Cultural Ascendancy", "You need 3 tokens to support each city, not 2.", C],
    ],
    6: [
      ["Cartography", "You may buy from stack 2 for 5 treasury and stack 7 for 13.", B],
      ["Rhetoric", "You may buy from stack 3 for 9 treasury.", B],
      ["Mining", "You may buy from stacks 6 and 8 for 13 treasury.", B],
      ["Wonder of the World", "Take 1 free card from a stack higher than your number of cities. Not with 9 cities.", B],
    ],
    10: [
      ["Diaspora", "Move up to 5 of your tokens anywhere on the board, within the limits."],
      ["Fundamentalism", "Destroy everything in an area next to yours over land."],
      ["Monotheism", "Take over everything in an area next to yours over land."],
      ["Politics", "Gain 5 treasury, or take over an area next to yours over land by paying 1 treasury for each unit point."],
      ["Provincial Empire", "Up to 5 players next to you each give you a commodity card worth 2 or more."],
      ["Trade Routes", "Discard commodity cards for treasury, at twice their face value."],
      ["Universal Doctrine", "Take over 1 pirate city or up to 5 barbarians anywhere."],
      ["Philosophy", "Protects you from Fundamentalism."],
      ["Theology", "Protects you from Monotheism."],
      ["Cultural Ascendancy", "Protects you from Politics."],
      ["Public Works", "Protects you from Provincial Empire."],
    ],
    11: [
      ["Agriculture", "Areas with a printed limit of 0, 1 or 2 hold 1 more token if only you are there."],
      ["Public Works", "Each area with your city may keep 1 of your tokens."],
      ["Cultural Ascendancy", "You need 3 tokens to support each city, not 2."],
    ],
    12: [
      ["Mining", "Your treasury tokens are worth 2 each.", A],
      ["Trade Empire", "Once a turn, 1 commodity card can stand in for a missing card in a set, if its face value is at least the same.", A],
      ["Library", "When you buy it, 1 other advance you buy this turn costs 40 less.", A],
      ["Anatomy", "When you buy it, take 1 science advance that costs less than 100 for free.", A],
      ["Monument", "When you buy it, take 20 extra credits in colors you choose.", A],
      ["Written Record", "When you buy it, take 10 extra credits in colors you choose.", A],
      ["Roadbuilding", "You can keep 1 more card.", B],
    ],
    13: [["Wonder of the World", "Counts as 1 more city.", A]],
  }),
  far: rows({
    1: [
      ["Administrative System", "You may collect 1 token more for each city.", A],
      ["School of Principle", "You don't collect tax for 2 of your cities.", A],
      ["Advanced Tax System", "Your cities don't revolt if you can't pay.", B],
    ],
    2: [["Sanitation System", "Add 1 token in up to 3 areas with your cities. Those tokens don't expand this turn.", A]],
    3: [
      ["Military Strategy", "You move after everyone else."],
      ["Horsemanship", "Your tokens may move 2 areas over land, unless the first step causes a conflict."],
      ["Postal System", "You may take a second step even if the first one causes a conflict."],
      ["Pound Lock", "Your tokens may also move up rivers."],
      ["Rigging and Knotting", "Your ships move up to 5 areas."],
      ["Magnetic Compass", "Your ships may cross open sea, but not stop there. In each area with a printed limit of 0, 1 token may take a second step."],
      ["Maritime Dominance", "Your ships carry up to 6 tokens."],
      ["The Great Wall", "Tokens can't cross walls, except yours and those of players with Gunpowder."],
      ["Gunpowder", "Your tokens may cross walls, and advances of other players don't stop you from entering or attacking."],
    ],
    4: [
      ["Martial Arts", "In the first round, others remove 2 tokens. No effect on others with Martial Arts.", A],
      ["Shamanism", "Choose 1 area before the conflicts. The first token you'd remove there stays.", A],
      ["Nomadic Lifestyle", "Barbarians always remove a token before you do. Areas with a printed limit of 0 hold 1 more token for you, once you're alone there.", A],
      ["Gunpowder", "You attack any city with 5 tokens, and the defender removes 2 tokens before the fight.", B],
      ["Feudalism", "After a successful attack, add up to 2 tokens from stock. No effect against another holder.", B],
      ["School of Principle", "Attacks on your cities need 2 more tokens. No effect against Gunpowder.", B],
    ],
    5: [
      ["Standardization", "Each new city costs 1 token less.", A],
      ["Urban Planning", "Wilderness cities cost 2 tokens less.", A],
      ["Temple Construction", "For each city, you may pay 1 of the tokens from treasury.", A],
      ["Paddy Field Farming", "Each new city costs 1 token more.", A],
      ["Paddy Field Farming", "Areas with a printed limit of 1 hold 1 more token if only you are there.", B],
      ["Nomadic Lifestyle", "Areas with a printed limit of 0 hold 1 more token if only you are there.", B],
      ["Sanitation System", "Areas with a printed limit of 2 hold 1 more token if only you are there.", B],
      ["School of Principle", "2 of your cities need no support.", C],
    ],
    6: [
      ["Movable Type Printing", "You may buy from stack 2 for 5 treasury and stack 3 for 9.", B],
      ["Metallurgy", "You may buy from stack 6 for 12 treasury.", B],
      ["Court Culture", "You may buy from stacks 7 and 8 for 14 treasury. If you do, take 1 free card from stack 1.", B],
      ["The Pinnacle Temple", "You may buy 1 card from any stack for 5 treasury.", B],
      ["Astrology", "Once a turn, discard a commodity card to take a card from a stack up to its face value.", B],
      ["Hydraulic Engineering", "You may buy up to 2 Water cards for 1 treasury each.", B],
      ["Literature", "Each card you buy costs 1 treasury less, but at least 1.", B],
    ],
    9: [["Pharmacology", "Once a turn, when another player's calamity damages you, discard commodity cards to prevent damage up to their face value."]],
    10: [
      ["Advanced Tax System", "Gain up to 10 treasury."],
      ["Alchemy", "Name a commodity and pay its face value in treasury. If it's on top of a stack you choose, take it."],
      ["Esoteric Doctrine", "Swap a credit of 10 for one in another color. Also protects you from being taken over by abilities, except Political Influence."],
      ["Maritime Dominance", "Move pirate ships near you up to 3 areas, and add 3 barbarians where each one stops. Also protects you from Treasure Voyages."],
      ["Mechanical Clock", "Take a credit of 10 in any color."],
      ["Peaceful Integration", "Take over up to 3 tokens next to you over land, at most 1 from each player. Also protects your cities from Religious Conversion."],
      ["Performing Arts", "Take over up to 5 barbarians next to you over land."],
      ["Political Influence", "Take over one player's units in an area next to you or your ship. Give them a commodity card worth 2 or more."],
      ["Primal Philosophy", "If you alone have the fewest advances in your block, take an advance worth 1 point for free."],
      ["Religious Conversion", "Take over 1 city next to you over land, also from pirates."],
      ["Standardization", "Pay 5 treasury to turn an area with a city site and 1 or more of your tokens into a city. Nobody else can be there."],
      ["The Great Wall", "Build 1 wall on a border of an area where you have units."],
      ["Treasure Voyages", "Players next to you or your ships each discard a commodity card worth 2 or more. Gain treasury up to twice the total."],
      ["Gunpowder", "Protects you from Political Influence."],
    ],
    11: [
      ["Paddy Field Farming", "Areas with a printed limit of 1 hold 1 more token if only you are there."],
      ["Nomadic Lifestyle", "Areas with a printed limit of 0 hold 1 more token if only you are there."],
      ["Sanitation System", "Areas with a printed limit of 2 hold 1 more token if only you are there."],
      ["School of Principle", "2 of your cities need no support."],
    ],
    12: [
      ["Treasure Voyages", "Your treasury tokens are worth 2 each.", A],
      ["Hydraulic Engineering", "You may spend up to 2 Water cards for 3 points each.", A],
      ["Silk Routes", "Once a turn, 1 commodity card can stand in for a missing card in a set, if its face value is higher.", A],
      ["Metallurgy", "If you buy without using treasury, gain 5 treasury.", A],
      ["Literature", "When you buy it, take a credit of 5 in any color.", A],
      ["Movable Type Printing", "When you buy it, take a credit of 10 in any color.", A],
      ["Paper Money", "When you buy it, take a credit of 10 in any color.", A],
      ["The Four Arts", "When you buy it, take credits of 10 in four colors, and give up a credit of 10 in the fifth.", A],
      ["The Great Wall", "When you buy it, build up to 7 walls on borders of areas where you have units.", A],
      ["Paper Money", "You can keep 1 more card.", B],
      ["Postal System", "You can keep 1 more card.", B],
      ["Horsemanship", "You can keep 1 card less.", B],
      ["Water Conservation", "2 Water cards don't count towards your limit.", B],
    ],
    13: [["The Pinnacle Temple", "Counts as 1 more city.", A]],
  }),
};

/** Advances that only give credits, so they change nothing in any phase. */
export const ONLY_CREDITS = ["Empiricism", "Literacy", "Mathematics"];

export const handLimit = (players: number) => (players <= 11 ? 8 : players <= 20 ? 9 : 10);

/** Every advance the cheat sheet mentions, in a phase or for a calamity. */
export const advancesMentioned = (family: Family) =>
  new Set([...ADVANCES[family], ...CALAMITIES.flatMap((c) => c[family] ?? [])].map((e) => e.advance));
