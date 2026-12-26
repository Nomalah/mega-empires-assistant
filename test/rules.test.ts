import assert from "node:assert/strict";
import { test } from "node:test";
import { empiresIn, PHASES, trackOf, type SetId } from "../shared/data.ts";
import { advance, confirm, edit, endNotice, movementOrder, newLobby, RuleError, start, waitingFor, type Config } from "../shared/game.ts";
import { blocksOf, setupFor } from "../shared/setups.ts";

const config: Config = {
  sets: ["west", "east"],
  empires: ["minoa", "saba", "assyria"],
  expert: false,
  confirm: PHASES.map((p) => p.confirm),
  movement: "together",
  autoAdvance: true,
};

function game(overrides: Partial<Config> = {}) {
  const g = newLobby();
  const c = { ...config, ...overrides };
  g.status = "picking";
  start(g, c, new Set(c.empires), 0);
  return { g, c, find: (id: string) => g.players.find((p) => p.empire === id)! };
}

test("only picked empires play, in ranking order", () => {
  const g = newLobby();
  assert.throws(() => start(g, config, new Set(["minoa"]), 0), RuleError);
  g.status = "picking";
  start(g, config, new Set(["assyria", "minoa"]), 0);
  assert.deepEqual(g.players.map((p) => p.empire), ["minoa", "assyria"]);
});

test("movement goes by census, then ranking, with Military last", () => {
  const { g, find } = game();
  find("minoa").census = 10;
  find("saba").census = 10;
  find("assyria").census = 20;
  const order = () => movementOrder(g.players).map((p) => p.empire);
  assert.deepEqual(order(), ["assyria", "minoa", "saba"]);
  find("assyria").military = true;
  assert.deepEqual(order(), ["minoa", "saba", "assyria"]);
});

test("one-at-a-time movement only accepts the next player", () => {
  const { g, c, find } = game({ movement: "ordered" });
  g.phase = 2;
  find("saba").census = 5;
  assert.deepEqual(waitingFor(g, c).map((p) => p.empire), ["saba"]);
  assert.throws(() => confirm(g, c, "minoa", {}), RuleError);
  confirm(g, c, "saba", {});
  assert.deepEqual(waitingFor(g, c).map((p) => p.empire), ["minoa"]);
});

test("numbers outside the game's limits are refused", () => {
  const { g, c } = game();
  g.phase = 1;
  for (const value of [56, -1, 2.5, "7", undefined]) assert.throws(() => confirm(g, c, "minoa", { value }), RuleError);
  confirm(g, c, "minoa", { value: 55 });
});

test("entering a new age needs its cities; markers move when the phase ends", () => {
  const { g, c, find } = game();
  g.phase = 12;
  // Minoa's Stone Age is a space longer than most.
  find("minoa").ast = 6;
  find("minoa").cities = 1;
  assert.throws(() => confirm(g, c, "minoa", { choice: "advance" }), /at least 2 cities/);
  find("minoa").cities = 2;
  confirm(g, c, "minoa", { choice: "advance" });
  assert.equal(find("minoa").ast, 6);
  advance(g, c, 0);
  assert.equal(find("minoa").ast, 7);
  assert.deepEqual([g.turn, g.phase], [2, 0]);
});

test("only the expert game moves a marker back", () => {
  for (const expert of [true, false]) {
    const { g, c, find } = game({ expert });
    g.phase = 12;
    find("minoa").ast = 7;
    if (expert) confirm(g, c, "minoa", { choice: "back" });
    else assert.throws(() => confirm(g, c, "minoa", { choice: "back" }), RuleError);
    advance(g, c, 0);
    assert.equal(find("minoa").ast, expert ? 6 : 7);
  }
});

test("sets offer the right number of empires, in ranking order", () => {
  assert.equal(empiresIn(["west", "east"]).length, 18);
  assert.equal(empiresIn(["feNorth", "feSouth"]).length, 10);
  assert.equal(empiresIn(["feNorth", "feSouth", "silk"]).length, 11);
  const all = empiresIn(["west", "east", "feNorth", "feSouth", "silk"]);
  assert.equal(all.length, 30);
  assert.deepEqual(all.slice(0, 4).map((e) => e.id), ["minoa", "mongol", "saba", "assyria"]);
  for (const expert of [true, false])
    for (const { id } of all) assert.ok(trackOf(id, expert).starts.every((s, i, a) => i === 0 || s > a[i - 1]!));
});

test("the basic game ends on the last space, and the expert game a turn after someone enters the last age", () => {
  const basic = game();
  basic.find("saba").ast = 16;
  assert.match(endNotice(basic.g, basic.c)!, /ends now/);

  const { g, c, find } = game({ expert: true });
  g.phase = 12;
  find("saba").ast = 15;
  find("saba").cities = 6;
  assert.equal(endNotice(g, c), null);
  confirm(g, c, "saba", { choice: "advance" });
  advance(g, c, 0);
  assert.match(endNotice(g, c)!, /final turn\.$/);
  g.phase = 12;
  advance(g, c, 0);
  assert.match(endNotice(g, c)!, /ends now/);
  // The host corrects a mistake: nobody is in the last age after all.
  edit(g, c, "saba", { ast: 15 });
  assert.equal(endNotice(g, c), null);
});

test("the rulebooks have a setup for each of these player counts", () => {
  const counts: [SetId[], number, number][] = [
    [["west"], 3, 9],
    [["east"], 3, 9],
    [["west", "east"], 10, 18],
    [["west", "east", "silk"], 10, 20],
    [["feNorth"], 3, 5],
    [["feSouth"], 3, 5],
    [["feNorth", "feSouth"], 6, 10],
    [["feNorth", "feSouth", "silk"], 6, 11],
    [["east", "feNorth", "feSouth", "silk"], 12, 20],
    [["west", "east", "feNorth", "feSouth", "silk"], 12, 30],
  ];
  for (const [sets, from, to] of counts)
    for (let n = from; n <= to; n++) {
      const { empires, official } = setupFor(sets, n);
      assert.ok(official, `${sets} has no setup for ${n}`);
      assert.equal(new Set(empires).size, n, `${sets} for ${n}`);
    }
});

test("blocks split large games evenly", () => {
  const all: SetId[] = ["west", "east", "feNorth", "feSouth", "silk"];
  const sizes = (sets: SetId[], n: number) => {
    const blocks = [...blocksOf(setupFor(sets, n).empires).values()];
    return ["West", "East", "Far East"].map((b) => blocks.filter((x) => x === b).length);
  };
  assert.deepEqual(sizes(["feNorth", "feSouth", "silk"], 11), [0, 0, 0]);
  assert.deepEqual(sizes(["west", "east"], 13), [6, 7, 0]);
  assert.deepEqual(sizes(all, 12), [0, 6, 6]);
  assert.deepEqual(sizes(all, 21), [7, 7, 7]);
  assert.deepEqual(sizes(all, 24), [8, 8, 8]);
  assert.deepEqual(sizes(all, 30), [10, 10, 10]);
  for (let n = 12; n <= 30; n++) {
    const used = sizes(all, n).filter((x) => x > 0);
    assert.ok(Math.max(...used) - Math.min(...used) <= 1, `${n} players: ${used}`);
  }
});

test("phases that need cities are skipped until someone has one", () => {
  const { g, c, find } = game({ skipWithoutCities: true });
  g.phase = 4;
  advance(g, c, 0);
  assert.equal(PHASES[g.phase]!.name, "A.S.T.");
  g.phase = 4;
  find("saba").cities = 1;
  advance(g, c, 0);
  assert.equal(PHASES[g.phase]!.name, "Trade Cards");
});

test("skipping without cities is decided each turn, before Trade Cards", () => {
  const { g, c } = game({ skipWithoutCities: true });
  const at = (name: string) => PHASES.findIndex((p) => p.name === name);
  const cities = (n: number) => g.players.forEach((p) => { p.cities = n; });

  g.phase = at("City Construction");
  cities(1);
  advance(g, c, 0);
  assert.equal(g.phase, at("Trade Cards"));

  // Everyone loses their cities during the turn: the rest of it is still played.
  g.phase = at("Calamity Resolution");
  cities(0);
  advance(g, c, 0);
  assert.equal(g.phase, at("Special Abilities"));

  // In a later turn without cities, the phases are skipped again.
  g.phase = at("City Construction");
  advance(g, c, 0);
  assert.equal(g.phase, at("A.S.T."));
});
