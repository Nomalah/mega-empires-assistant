import assert from "node:assert/strict";
import { test } from "node:test";
import { empiresIn, PHASES, trackOf } from "../shared/data.ts";
import { advance, confirm, movementOrder, newLobby, RuleError, start, waitingFor, type Config } from "../shared/game.ts";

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
  advance(g, 0);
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
    advance(g, 0);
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
