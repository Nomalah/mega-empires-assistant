import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_ERA_STARTS, PHASES } from "../shared/data.ts";
import { advance, confirm, movementOrder, newLobby, RuleError, start, waitingFor, type Config } from "../shared/game.ts";

const config: Config = {
  empires: ["minoa", "saba", "assyria"],
  expert: false,
  eraStarts: DEFAULT_ERA_STARTS,
  confirm: PHASES.map((p) => p.confirm),
  movement: "together",
  autoAdvance: true,
};

function game(overrides: Partial<Config> = {}) {
  const g = newLobby();
  const c = { ...config, ...overrides };
  start(g, c, new Set(c.empires), 0);
  return { g, c, find: (id: string) => g.players.find((p) => p.empire === id)! };
}

test("only picked empires play, in ranking order", () => {
  const g = newLobby();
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
  find("minoa").ast = 4;
  find("minoa").cities = 1;
  assert.throws(() => confirm(g, c, "minoa", { choice: "advance" }), /at least 2 cities/);
  find("minoa").cities = 2;
  confirm(g, c, "minoa", { choice: "advance" });
  assert.equal(find("minoa").ast, 4);
  advance(g, 0);
  assert.equal(find("minoa").ast, 5);
  assert.deepEqual([g.turn, g.phase], [2, 0]);
});

test("only the expert game moves a marker back", () => {
  for (const expert of [true, false]) {
    const { g, c, find } = game({ expert });
    g.phase = 12;
    find("minoa").ast = 6;
    if (expert) confirm(g, c, "minoa", { choice: "back" });
    else assert.throws(() => confirm(g, c, "minoa", { choice: "back" }), RuleError);
    advance(g, 0);
    assert.equal(find("minoa").ast, expert ? 5 : 6);
  }
});
