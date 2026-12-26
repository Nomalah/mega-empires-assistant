import assert from "node:assert/strict";
import { test } from "node:test";
import { CALAMITIES, calamityLimits, overLimit } from "../shared/calamities.ts";
import { ADVANCES, advancesMentioned, ONLY_CREDITS, RULES, type Family } from "../shared/cheatsheet.ts";
import { empiresIn, PHASES, type SetId } from "../shared/data.ts";
import { advance, confirm, endBreak, finish, newLobby, RESOLUTION_PHASE, RuleError, SELECTION_PHASE, start, takeBreak, TAX_PHASE, turnEvent, type Config } from "../shared/game.ts";
import { awards, citiesLost, paceOf } from "../shared/recap.ts";
import {
  revoltsStayInBlock, addCalamity, askedForStock, choicesFor, choosing, currentCalamity, currentHeld, eventActors, keepCalamities, sameBlock, setBeneficiary, settle, skipEvent, visibleCalamities,
} from "../shared/resolution.ts";

function game(count = 6, sets: SetId[] = ["west", "east"]) {
  const c: Config = { sets, empires: empiresIn(sets).map((e) => e.id).slice(0, count), expert: false, confirm: PHASES.map((p) => p.confirm), movement: "together", autoAdvance: true };
  const g = newLobby();
  g.status = "picking";
  start(g, c, new Set(c.empires), 0);
  for (const p of g.players) p.cities = 3;
  return { g, c, ids: g.players.map((p) => p.empire), find: (id: string) => g.players.find((p) => p.empire === id)! };
}

/** Starts phase 9 with these calamities. */
function resolve(setup: ReturnType<typeof game>, held: Record<number, { id: string; from?: string }[]>) {
  const { g, c, ids } = setup;
  g.phase = SELECTION_PHASE;
  for (const p of g.players) p.confirmed = false;
  for (const [i, id] of ids.entries()) confirm(g, c, id, { held: held[i] ?? [] });
  advance(g, c, 0);
  assert.equal(g.phase, RESOLUTION_PHASE);
}

test("calamities come up by stack, with the one that can't be traded first, and stay secret until then", () => {
  const setup = game();
  const { g, c, ids } = setup;
  resolve(setup, { 0: [{ id: "superstition" }], 1: [{ id: "flood" }], 2: [{ id: "treachery", from: ids[3] }] });
  assert.equal(currentCalamity(g)!.id, "treachery");
  assert.equal(currentHeld(g)[0]!.gains, ids[3]);
  assert.deepEqual(visibleCalamities(g, null).calamities!.map((h) => h.id), ["treachery"]);
  assert.deepEqual(visibleCalamities(g, null).faceDown, { [ids[0]!]: 1, [ids[1]!]: 1 });
  assert.deepEqual(visibleCalamities(g, ids[0]!).calamities!.map((h) => h.id).sort(), ["superstition", "treachery"]);
  confirm(g, c, ids[2]!, {});
  assert.equal(currentCalamity(g)!.id, "flood");
  confirm(g, c, ids[1]!, {});
  assert.equal(currentCalamity(g)!.id, "superstition");
  assert.throws(() => confirm(g, c, ids[1]!, {}) ?? skipEvent({ ...g, step: "deal" }) ?? confirm(g, c, "rome", {}), RuleError);
  confirm(g, c, ids[0]!, {});
  assert.deepEqual(eventActors(g), []);
  assert.equal(setup.find(ids[0]!).struck, 1);
});

test("too many calamities are discarded at random until they're within the limit", () => {
  assert.deepEqual(calamityLimits(5, false), { total: 2, major: 2, tradeable: 2 });
  assert.deepEqual(calamityLimits(18, false), { total: 3, major: 2, tradeable: 2 });
  assert.deepEqual(calamityLimits(18, true), { total: 3, major: 3, tradeable: 2 });
  const { g, ids } = game();
  keepCalamities(g, ids[0]!, ["famine", "flood", "epidemic", "regression"].map((id) => ({ id })), () => 0.5);
  assert.equal(g.calamities!.length, 2);
  assert.equal(g.discards!.length, 2);
  assert.ok(!overLimit(g.calamities!.map((h) => h.id), calamityLimits(6, false)));
  assert.throws(() => keepCalamities(g, ids[1]!, [{ id: "famine" }, { id: "famine" }]), RuleError);
  assert.throws(() => keepCalamities(g, ids[1]!, [{ id: "typhoon" }]), RuleError);
  assert.throws(() => keepCalamities(g, ids[1]!, [{ id: "tempest" }]), /isn't in this game/);
});

test("without a trader, the most cities in stock gains, then the most tokens in stock, then the A.S.T. order", () => {
  const setup = game();
  const { g, c, ids, find } = setup;
  for (const p of g.players) p.cities = 5;
  find(ids[1]!).cities = find(ids[4]!).cities = find(ids[5]!).cities = 2;
  resolve(setup, { 1: [{ id: "civilwar" }] });
  // The victim has as many cities in stock, but can't gain from their own calamity.
  assert.deepEqual(askedForStock(g), [ids[4], ids[5]]);
  confirm(g, c, ids[4]!, { stock: 10 });
  assert.equal(currentHeld(g)[0]!.gains, undefined);
  confirm(g, c, ids[5]!, { stock: 10 });
  assert.equal(currentHeld(g)[0]!.gains, ids[4]);
  setBeneficiary(g, ids[1], ids[0]);
  assert.equal(currentHeld(g)[0]!.gains, ids[0]);
  assert.throws(() => setBeneficiary(g, ids[1], ids[1]), RuleError);
});

test("in large games, two copies of a calamity never hit the same player twice, and fixed ones stay in the block", () => {
  const setup = game(30, ["west", "east", "feNorth", "feSouth", "silk"]);
  const { g, c, ids } = setup;
  const west = ids.filter((id) => sameBlock(g, id, ids[0]!));
  const east = ids.filter((id) => sameBlock(g, id, "maurya"));
  resolve(setup, { [ids.indexOf(west[0]!)]: [{ id: "famine" }], [ids.indexOf(east[0]!)]: [{ id: "famine" }] });
  const first = choosing(g)!;
  const open = choicesFor(g, first);
  assert.ok(open.every((id) => sameBlock(g, id, first.empire) && id !== first.empire));
  assert.throws(() => confirm(g, c, first.empire, { victims: open.slice(0, 4) }), /3 at most/);
  confirm(g, c, first.empire, { victims: open.slice(0, 3) });
  const second = choosing(g)!;
  assert.notEqual(second.empire, first.empire);
  assert.ok(open.slice(0, 3).every((id) => !choicesFor(g, second).includes(id)));
  assert.throws(() => confirm(g, c, second.empire, { victims: [open[0]] }), RuleError);
});

test("Regression moves the marker back, and a forgotten calamity can be added", () => {
  const setup = game();
  const { g, c, ids, find } = setup;
  find(ids[0]!).ast = 5;
  resolve(setup, { 0: [{ id: "regression" }] });
  addCalamity(g, ids[2], "corruption");
  assert.equal(currentCalamity(g)!.id, "corruption");
  skipEvent(g);
  confirm(g, c, ids[0]!, { back: 1 });
  assert.equal(find(ids[0]!).ast, 4);
});

test("a tax revolt moves cities to the player with the most in stock who has no revolt", () => {
  const { g, c, ids, find } = game();
  g.phase = TAX_PHASE;
  delete g.step;
  for (const p of g.players) {
    p.cities = 6;
    p.confirmed = false;
  }
  find(ids[3]!).cities = 1;
  find(ids[4]!).cities = 8;
  find(ids[5]!).cities = 2;
  for (const id of ids) confirm(g, c, id, id === ids[0] ? { revolt: 2 } : id === ids[3] ? { revolt: 1 } : {});
  advance(g, c, 0);
  assert.equal(g.step, "revolts");
  assert.equal(g.revolts!.find((r) => r.empire === ids[0])!.gains, ids[5]);
  confirm(g, c, ids[0]!, {});
  assert.equal(find(ids[0]!).cities, 4);
  assert.equal(find(ids[5]!).cities, 4);
  assert.throws(() => confirm(g, c, ids[1]!, {}) ?? settle(g) ?? setBeneficiary(g, ids[0], ids[1]), RuleError);
  setBeneficiary(g, ids[3], ids[4]);
  confirm(g, c, ids[3]!, {});
  assert.equal(find(ids[4]!).cities, 9);
  advance(g, c, 0);
  assert.equal(g.phase, 1);
  assert.equal(g.revolts, undefined);
});

test("a break stops every clock", () => {
  const { g, c, ids } = game();
  g.phaseStartedAt = 1000;
  g.tradeEndsAt = 60_000;
  takeBreak(g, 10, 5000);
  assert.throws(() => advance(g, c, 6000), /break/);
  g.players[0]!.confirmed = false;
  assert.throws(() => confirm(g, c, ids[0]!, { value: 1 }), /break/);
  assert.equal(paceOf(g, c, 100_000).turn, 4);
  endBreak(g, 25_000);
  assert.deepEqual([g.phaseStartedAt, g.tradeEndsAt, g.break], [21_000, 80_000, undefined]);
});

test("the pace counts whole turns, and the recap counts lost cities", () => {
  const { g, c, ids, find } = game();
  g.turn = 3;
  g.times = [[60, 60], [120, 120]];
  g.phaseStartedAt = 0;
  for (const p of g.players) p.ast = 3;
  find(ids[1]!).ast = 14;
  const pace = paceOf(g, c, 30_000);
  assert.deepEqual([pace.turn, pace.average, pace.turnsLeft, pace.phases[0]], [30, 180, 2, { last: 120, average: 90 }]);
  assert.equal(pace.endsAt, 30_000 + (150 + 180) * 1000);
  g.record = Object.fromEntries(ids.map((id) => [id, [[10, 1, 1, 2]]]));
  g.record[ids[0]!] = [[10, 5, 3, 2], [12, 2, 2, 3]];
  assert.equal(citiesLost(g, ids[0]!), 3);
  finish(g);
  assert.deepEqual(awards(g).find((a) => a.title === "Most cities lost"), { title: "Most cities lost", empires: [ids[0]], value: "3 cities" });
});

const ROSTER: Record<Family, string> = {
  west: "Advanced Military, Agriculture, Anatomy, Architecture, Astronavigation, Calendar, Cartography, Cloth Making, Coinage, Cultural Ascendancy, Deism, Democracy, Diaspora, Diplomacy, Drama and Poetry, Empiricism, Engineering, Enlightenment, Fundamentalism, Law, Library, Literacy, Masonry, Mathematics, Medicine, Metalworking, Military, Mining, Monarchy, Monotheism, Monument, Music, Mysticism, Mythology, Naval Warfare, Philosophy, Politics, Pottery, Provincial Empire, Public Works, Rhetoric, Roadbuilding, Sculpture, Theocracy, Theology, Trade Empire, Trade Routes, Universal Doctrine, Urbanism, Wonder of the World, Written Record",
  far: "Administrative System, Advanced Tax System, Alchemy, Astrology, Court Culture, Esoteric Doctrine, Feudalism, Gunpowder, Horsemanship, Hydraulic Engineering, Literature, Magnetic Compass, Maritime Dominance, Martial Arts, Mechanical Clock, Metallurgy, Military Strategy, Movable Type Printing, Nomadic Lifestyle, Paddy Field Farming, Paper Money, Peaceful Integration, Performing Arts, Pharmacology, Political Influence, Postal System, Pound Lock, Primal Philosophy, Religious Conversion, Rigging and Knotting, Sanitation System, School of Principle, Shamanism, Silk Routes, Spiritual Guidance, Standardization, Syllabic Script, Temple Construction, The Four Arts, The Great Wall, Theater, The Pinnacle Temple, Treasure Voyages, Urban Planning, Water Conservation",
};

test("the cheat sheet covers every phase and every civilization advance", () => {
  assert.equal(RULES.length, PHASES.length);
  for (const family of ["west", "far"] as const) {
    const roster = ROSTER[family].split(", ");
    const mentioned = advancesMentioned(family);
    assert.deepEqual(roster.filter((a) => !mentioned.has(a) && !ONLY_CREDITS.includes(a)), [], "missing");
    assert.deepEqual([...mentioned].filter((a) => !roster.includes(a)), [], "unknown");
    for (const e of ADVANCES[family]) assert.ok(e.phase >= 0 && e.phase < PHASES.length);
  }
  const stacks = CALAMITIES.map((c) => c.stack);
  assert.deepEqual(stacks, stacks.toSorted((a, b) => a - b));
});

test("only the Far East and The Silk Road bring pirates, and keep tax revolts in a block", () => {
  const west = game(18).g;
  const far = game(8, ["feNorth", "feSouth"]).g;
  const all = game(30, ["west", "east", "feNorth", "feSouth", "silk"]).g;
  assert.deepEqual([west, far, all].map(revoltsStayInBlock), [false, false, true]);
  for (const g of [west, far, all]) Object.assign(g, { turn: 6, phase: TAX_PHASE });
  assert.equal(turnEvent(west), null);
  assert.match(turnEvent(far)!, /Pirate Incursion/);
  far.turn = 7;
  assert.equal(turnEvent(far), null);
});
