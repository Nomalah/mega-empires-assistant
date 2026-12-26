import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { empiresIn, PHASES, SETS } from "../shared/data.ts";
import {
  cardLines, isBuying, SELECTION_PHASE, TAX_PHASE, isOrderedMovement, lastSpace, movementOrder, mustGoBack, nextRequirement, TRADE_PHASE, waitingFor, type PublicGame,
} from "../shared/game.ts";
import { CALAMITIES, getCalamity, overLimit, victimCount } from "../shared/calamities.ts";
import { askedForStock, calamitiesIn, choicesFor, choosing, currentCalamity, currentHeld, isEventStep, limitsIn, sameBlock } from "../shared/resolution.ts";
import { setupFor } from "../shared/setups.ts";
import { createApp } from "../server/app.ts";

// Plays games with random sets, player counts, empires, rules and mishaps. Each game has its own
// seed, shown in the test's name. Run one again with: SEED=123 GAMES=1 npm test
const GAMES = Number(process.env.GAMES ?? 10);
const FIRST_SEED = Number(process.env.SEED ?? Math.floor(Math.random() * 1_000_000));

/** Mulberry32, a small random number generator that repeats for the same seed. */
function randomFrom(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const chance = (p: number) => next() < p;
  const pick = <T>(list: readonly T[]) => list[int(0, list.length - 1)]!;
  const shuffle = <T>(list: readonly T[]) => list.map((x) => [next(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  return { int, chance, pick, shuffle };
}

const { server, stop } = createApp({
  dataDir: mkdtempSync(join(tmpdir(), "mega-random-")),
  webDir: "/nonexistent",
  hostPassword: "secret",
  pusher: { publicKey: "key", send: async () => true },
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
after(stop);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

async function post(path: string, body: object): Promise<{ status: number; body: any }> {
  const res = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
async function ok(path: string, body: object) {
  const res = await post(path, body);
  assert.equal(res.status, 200, `${path} ${JSON.stringify(body)}: ${JSON.stringify(res.body)}`);
  return res.body;
}

/** Things that have to hold on every screen, whatever has happened. */
function check(g: PublicGame) {
  const taken = g.people.flatMap((p) => p.empire ?? []);
  assert.equal(new Set(taken).size, taken.length, "two people hold the same empire");
  for (const empire of taken) assert.ok(g.config.empires.includes(empire), `${empire} is out of play`);
  const available = empiresIn(g.config.sets).map((e) => e.id);
  assert.deepEqual(g.config.empires, available.filter((id) => g.config.empires.includes(id)), "empires are out of order or not in the sets");
  for (const p of g.players) assert.ok(p.ast >= 1 && p.ast <= lastSpace(p.empire, g.config), `${p.empire} is off the A.S.T.`);
  for (const p of g.players) assert.ok(p.cities >= 0 && p.cities <= 9, `${p.empire} has ${p.cities} cities`);
  const order = movementOrder(g.players);
  for (const [i, p] of order.entries()) {
    const next = order[i + 1];
    if (next && p.military === next.military) assert.ok((p.census ?? -1) >= (next.census ?? -1), "movement isn't in census order");
    if (next) assert.ok(Number(p.military) <= Number(next.military), "Military has to move last");
  }
}

/** The rules for who gains from a calamity, and who can be chosen. */
function checkEvents(g: PublicGame) {
  const held = currentHeld(g);
  const all = held.flatMap((h) => h.victims ?? []);
  assert.equal(new Set(all).size, all.length, "someone was chosen twice");
  for (const h of held) {
    assert.ok(h.gains !== h.empire && !h.victims?.includes(h.empire));
    if (h.gains) assert.ok(!h.victims?.includes(h.gains), "the beneficiary was chosen");
    if (getCalamity(h.id).kind !== "fixed") continue;
    for (const empire of [h.gains, ...(h.victims ?? [])]) if (empire) assert.ok(sameBlock(g, h.empire, empire), "someone from another block is involved");
  }
  if (g.step === "major") assert.equal(new Set(held.map((h) => h.id)).size, 1);
}

async function play(seed: number): Promise<string> {
  const { int, chance, pick, shuffle } = randomFrom(seed);
  let sets = SETS.map((s) => s.id).filter(() => chance(0.6));
  if (empiresIn(sets).length < 3) sets = ["west", ...sets.filter((s) => s !== "west")];
  const most = empiresIn(sets).length;
  const count = int(3, most);
  const config = {
    sets,
    expert: chance(0.5),
    confirm: PHASES.map((p) => !!p.input || chance(0.6)),
    movement: pick(["together", "ordered"]),
    autoAdvance: chance(0.7),
    skipWithoutCities: chance(0.5),
  };
  const { code, hostToken } = await ok("/host/games", { password: "secret", config });
  const host = async (body: object) => {
    const g: PublicGame = await ok(`/games/${code}/host`, { token: hostToken, ...body });
    check(g);
    return g;
  };
  const act = (token: string, body: object) => ok(`/games/${code}/act`, { token, ...body }) as Promise<PublicGame>;

  // Waiting room, with some people leaving again.
  const seats = new Map<string, string>();
  const enter = async (name: string) => {
    const { id, token } = await ok(`/games/${code}/join`, { name });
    seats.set(id, token);
    return { id, token };
  };
  for (let i = 0; i < count; i++) await enter(`Player ${i}`);
  if (chance(0.3)) {
    const { id, token } = await enter("Visitor");
    assert.equal((await post(`/games/${code}/act`, { token, type: "pick", empire: empiresIn(sets)[0]!.id })).status, 409);
    if (count === most) assert.equal((await post(`/games/${code}/host`, { token: hostToken, type: "openPicking" })).status, 409);
    await act(token, { type: "leave" });
    seats.delete(id);
  }

  // Empire selection.
  let g = await host({ type: "openPicking" });
  const setup = setupFor(g.config.sets, count);
  assert.deepEqual(g.config.empires, setup.empires);
  if (setup.official) assert.equal(setup.empires.length, count);
  for (const empire of shuffle(g.config.empires).slice(count)) g = await host({ type: "setInPlay", empire, on: false });
  assert.equal(g.config.empires.length, count);
  const out = empiresIn(g.config.sets).find((e) => !g.config.empires.includes(e.id));
  const [first] = seats.values();
  if (out) assert.equal((await post(`/games/${code}/act`, { token: first, type: "pick", empire: out.id })).status, 409);
  const choices = shuffle(g.config.empires);
  // Everyone grabs a random empire at once, so some clash. The rest then take what's left.
  await Promise.all([...seats.values()].map((token) => post(`/games/${code}/act`, { token, type: "pick", empire: pick(choices) })));
  g = await (await fetch(`${base}/games/${code}`)).json();
  check(g);
  for (const person of g.people) {
    if (person.empire) continue;
    const free = choices.find((e) => !g.people.some((p) => p.empire === e))!;
    g = chance(0.8) ? await act(seats.get(person.id)!, { type: "pick", empire: free }) : await host({ type: "assign", person: person.id, empire: free });
  }
  // A last-minute change of mind: one empire goes out of play, and comes back.
  if (chance(0.3)) {
    const person = pick(g.people);
    g = await host({ type: "setInPlay", empire: person.empire, on: false });
    assert.equal(g.people.find((p) => p.id === person.id)!.empire, null);
    await host({ type: "setInPlay", empire: person.empire, on: true });
    g = await act(seats.get(person.id)!, { type: "pick", empire: person.empire });
  }
  g = await host({ type: "start" });
  assert.equal(g.players.length, count);

  const at = () => ({ turn: g.turn, phase: g.phase, step: g.step });
  const token = (empire: string) => seats.get(g.people.find((p) => p.empire === empire)!.id)!;
  const lucky = pick(g.players).empire;

  /** Up to four random calamities. Some would never go together at a real table, which only makes it harder. */
  const hand = (empire: string) =>
    chance(0.8)
      ? []
      : shuffle(calamitiesIn(g)).slice(0, int(1, 4)).map(({ id }) => ({ id, from: chance(0.6) ? pick(g.players.filter((p) => p.empire !== empire)).empire : null }));

  while (!g.players.some((p) => p.ast >= lastSpace(p.empire, g.config))) {
    assert.ok(g.turn < 80, "the game never ends");
    const here = at();

    if (chance(0.03)) {
      // Someone's phone dies, and they come back on another one.
      const person = pick(g.people);
      const old = seats.get(person.id)!;
      const fresh = await ok(`/games/${code}/rejoin`, { name: person.name });
      g = await host({ type: "allowRejoin", person: person.id });
      seats.set(person.id, fresh.token);
      assert.equal((await post(`/games/${code}/act`, { token: old, type: "military", on: true })).status, 401);
      assert.equal(g.people.find((p) => p.id === person.id)!.empire, person.empire);
    }
    if (chance(0.03)) g = await act(token(pick(g.players).empire), { type: "military", on: chance(0.5) });
    if (chance(0.02) && g.canGoBack) {
      const before = here.turn * PHASES.length + here.phase;
      g = await host({ type: "back", ...here });
      const after = g.turn * PHASES.length + g.phase;
      assert.ok(after < before || (after === before && here.step !== undefined));
      continue;
    }

    if (chance(0.01)) {
      g = await host({ type: "break", minutes: int(1, 60) });
      const someone = waitingFor(g, g.config)[0];
      if (someone && g.step !== "deal") assert.equal((await post(`/games/${code}/act`, { token: token(someone.empire), type: "confirm", ...here })).status, 409);
      assert.equal((await post(`/games/${code}/host`, { token: hostToken, type: "next", ...here })).status, 409);
      g = await host({ type: "endBreak" });
    }

    const waiting = waitingFor(g, g.config);
    if (waiting.length > 0 && g.step === "deal") {
      // Two dealers could work on two blocks at once, so any of the lines can go on.
      assert.equal(waiting.length, cardLines(g).filter((line) => line.some((p) => !p.confirmed)).length);
      const { empire } = pick(waiting);
      assert.equal((await post(`/games/${code}/act`, { token: token(empire), type: "confirm", ...here })).status, 409);
      g = await host({ type: "confirmFor", empire, ...here });
      continue;
    }
    if (waiting.length > 0 && isEventStep(g)) {
      checkEvents(g);
      if (chance(0.03)) {
        const event = currentCalamity(g)?.id ?? (g.step === "minor" ? "minor" : g.revolts!.find((x) => !x.done && waiting.some((p) => p.empire === x.empire))?.empire);
        if (event) {
          g = await host({ type: "skipEvent", event });
          continue;
        }
      }
      const { empire } = pick(waiting);
      const chooser = choosing(g);
      const calamity = currentCalamity(g)?.id;
      const answer =
        askedForStock(g).includes(empire) ? { stock: int(0, 55) }
        : chooser?.empire === empire ? { victims: shuffle(choicesFor(g, chooser)).slice(0, victimCount(getCalamity(chooser.id), count)) }
        : { back: int(0, 2) };
      g = await act(token(empire), { type: "confirm", ...here, ...answer });
      if (g.step === "major" && calamity && currentCalamity(g)) {
        const at = (id: string) => CALAMITIES.findIndex((c) => c.id === id);
        assert.ok(at(currentCalamity(g)!.id) >= at(calamity), "calamities are out of order");
      }
      if ((g.step === "minor" || g.step === "major") && chance(0.1)) g = await act(token(empire), { type: "cities", value: int(0, 9) });
      check(g);
      continue;
    }
    if (g.phase === TRADE_PHASE) assert.ok(waiting.length === 0 && g.tradeEndsAt !== undefined);
    if (waiting.length === 0) {
      g = await host({ type: "next", ...here });
      continue;
    }
    const oneByOne = isOrderedMovement(g, g.config) || isBuying(g);
    if (oneByOne) {
      assert.equal(waiting.length, isBuying(g) ? cardLines(g).filter((line) => line.some((p) => !p.confirmed)).length : 1);
      const other = g.players.find((p) => !p.confirmed && !waiting.includes(p));
      if (other) assert.equal((await post(`/games/${code}/act`, { token: token(other.empire), type: "confirm", ...here })).status, 409);
    }
    // Now and then somebody never answers, and the host goes on without them.
    const silent = !oneByOne && chance(0.05) ? pick(waiting).empire : null;
    const input = PHASES[g.phase]!.input;
    for (const p of shuffle(waiting)) {
      if (p.empire === silent) continue;
      const canAdvance = p.cities >= nextRequirement(p, g.config).cities && p.ast < lastSpace(p.empire, g.config);
      const answer =
        input === "census" ? { value: int(0, 55) }
        : input === "cities" ? { value: p.empire === lucky ? int(6, 9) : int(0, 9) }
        : input === "ast" ? { choice: mustGoBack(p, g.config) ? "back" : canAdvance && (p.empire === lucky || chance(0.7)) ? "advance" : "stay" }
        : input === "calamities" ? { held: hand(p.empire) }
        : here.phase === TAX_PHASE && p.cities > 0 && chance(0.1) ? { revolt: int(1, p.cities) }
        : {};
      g = await act(token(p.empire), { type: "confirm", ...here, ...answer });
      if (here.phase === SELECTION_PHASE && g.phase === SELECTION_PHASE) {
        const mine = g.calamities!.filter((h) => h.empire === p.empire);
        assert.equal(g.calamities!.length, mine.length, "someone else's calamities are visible");
        assert.ok(!overLimit(mine.map((h) => h.id), limitsIn(g)), "too many calamities");
      }
    }
    check(g);
    const moved = g.turn !== here.turn || g.phase !== here.phase || g.step !== here.step;
    if (oneByOne && !moved) continue;
    assert.equal(moved, g.config.autoAdvance && silent === null);
    if (!moved) g = await host({ type: "next", ...here });
  }
  g = await host({ type: "finish" });
  assert.equal(g.status, "finished");
  return `${count} players, ${sets.join("+")}, ${config.expert ? "expert" : "basic"}, ${g.turn} turns`;
}

for (let seed = FIRST_SEED; seed < FIRST_SEED + GAMES; seed++)
  test(`random game ${seed}`, async (t) => {
    t.diagnostic(await play(seed));
  });

test("every setup matches its player count and only uses empires from its sets", () => {
  for (let mask = 1; mask < 2 ** SETS.length; mask++) {
    const sets = SETS.map((s) => s.id).filter((_, i) => mask & (1 << i));
    const all = empiresIn(sets).map((e) => e.id);
    for (let count = 1; count <= all.length; count++) {
      const { empires, official } = setupFor(sets, count);
      assert.deepEqual(empires, all.filter((id) => empires.includes(id)), `${sets} for ${count}`);
      assert.equal(new Set(empires).size, empires.length);
      if (official) assert.equal(empires.length, count, `${sets} for ${count}`);
      else assert.deepEqual(empires, all);
    }
  }
});
