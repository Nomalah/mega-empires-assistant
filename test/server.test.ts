import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { WebSocket } from "ws";
import { EMPIRES, PHASES, SETS } from "../shared/data.ts";
import type { PublicGame } from "../shared/game.ts";
import { createApp } from "../server/app.ts";
import type { PushMessage } from "../server/push.ts";

const dataDir = mkdtempSync(join(tmpdir(), "mega-"));
const pushes: { endpoint: string; message: PushMessage }[] = [];
const pusher = {
  publicKey: "key",
  send: async ({ endpoint }: { endpoint: string }, message: PushMessage) => {
    pushes.push({ endpoint, message });
    return !endpoint.endsWith("/dead");
  },
};

async function run() {
  const { server, stop } = createApp({ dataDir, webDir: "/nonexistent", hostPassword: "secret", pusher });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  after(stop);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const post = async (path: string, body: object) => {
    const res = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const ok = async (path: string, body: object) => {
    const res = await post(path, body);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body;
  };
  return { base, stop, post, ok, view: async (code: string) => (await (await fetch(`${base}/games/${code}`)).json()) as PublicGame };
}

const config = {
  sets: SETS.map((s) => s.id),
  expert: false,
  confirm: PHASES.map((p) => p.confirm),
  movement: "together",
  autoAdvance: true,
};
const subscription = (name: string) => ({ endpoint: `https://fcm.googleapis.com/${name}`, keys: { p256dh: "a", auth: "b" } });

test("30 people play until someone reaches the last space", async () => {
  const { ok, post, view, base } = await run();
  const { code, hostToken } = await ok("/host/games", { password: "secret", config });
  const host = (body: object) => ok(`/games/${code}/host`, { token: hostToken, ...body });
  const people: { empire: string; token: string }[] = [];
  for (const [i, { id }] of EMPIRES.entries()) {
    const { token } = await ok(`/games/${code}/join`, { name: `P${i}` });
    await ok(`/games/${code}/act`, { token, type: "subscribe", subscription: subscription(id) });
    people.push({ empire: id, token });
  }
  await host({ type: "openPicking" });
  assert.equal(pushes.length, 30);
  for (const { empire, token } of people) await ok(`/games/${code}/act`, { token, type: "pick", empire });
  await host({ type: "start" });
  assert.equal(pushes.length, 60);

  for (;;) {
    const g = await view(code);
    if (g.players.some((p) => p.ast >= 16)) break;
    assert.ok(g.turn < 30);
    if (!config.confirm[g.phase]) {
      await host({ type: "next", turn: g.turn, phase: g.phase });
      continue;
    }
    const input = PHASES[g.phase]!.input;
    // Everyone answers at the same moment.
    await Promise.all(
      people.map(({ token }, i) =>
        ok(`/games/${code}/act`, {
          token,
          type: "confirm",
          turn: g.turn,
          phase: g.phase,
          ...(input === "census" ? { value: (i * 7 + g.turn) % 56 } : input === "cities" ? { value: Math.min(9, 5 + (i % 5)) } : {}),
          choice: "advance",
        }),
      ),
    );
    const next = await view(code);
    assert.notEqual(next.phase, g.phase);
  }
  const end = await view(code);
  assert.equal(end.turn, 16);
  assert.ok(end.players.every((p) => p.ast === 16));

  const publicText = await (await fetch(`${base}/games/${code}`)).text();
  for (const secret of [hostToken, people[0]!.token, "fcm.googleapis"]) assert.ok(!publicText.includes(secret));

  // A stale confirmation must not count for the next phase.
  const stale = await post(`/games/${code}/act`, { token: people[0]!.token, type: "confirm", turn: 1, phase: 0 });
  assert.equal(stale.status, 409);

  // Restarting the server keeps the game.
  const again = await run();
  assert.deepEqual(await again.view(code), end);
});

test("waiting room, host override and going back", async () => {
  const { ok, post, view } = await run();
  const { code, hostToken } = await ok("/host/games", { password: "secret", config });
  const join = async (name: string) => (await ok(`/games/${code}/join`, { name })).token as string;
  const [ann, bob] = [await join("Ann"), await join("Bob")];
  const act = (token: string, body: object) => post(`/games/${code}/act`, { token, ...body });
  assert.equal((await post(`/games/${code}/join`, { name: "ann" })).status, 422);
  assert.match((await act(ann, { type: "pick", empire: "rome" })).body.error, /hasn't opened/);
  await ok(`/games/${code}/host`, { token: hostToken, type: "openPicking" });
  assert.equal((await act(ann, { type: "pick", empire: "rome" })).status, 200);
  assert.match((await act(bob, { type: "pick", empire: "rome" })).body.error, /Ann already has Rome/);
  await act(bob, { type: "pick", empire: "egypt" });

  assert.equal((await post(`/games/${code}/host`, { token: ann, type: "start" })).status, 401);
  const host = (body: object) => ok(`/games/${code}/host`, { token: hostToken, ...body });
  await host({ type: "start" });
  await act(ann, { type: "confirm", turn: 1, phase: 0 });
  assert.equal((await view(code)).phase, 0);
  await host({ type: "next", turn: 1, phase: 0 });
  assert.equal((await view(code)).phase, 1);
  await host({ type: "back" });
  const g = await view(code);
  assert.equal(g.phase, 0);
  assert.deepEqual(g.players.map((p) => [p.empire, p.confirmed]), [["rome", true], ["egypt", false]]);
});

test("push subscriptions are limited to real services, and dead ones are dropped", async () => {
  const { ok, post } = await run();
  const { code, hostToken } = await ok("/host/games", { password: "secret", config });
  const { token } = await ok(`/games/${code}/join`, { name: "Ann" });
  const subscribe = (s: object) => post(`/games/${code}/act`, { token, type: "subscribe", subscription: s });
  assert.equal((await subscribe({ ...subscription("x"), endpoint: "https://192.168.0.1/x" })).status, 409);
  assert.equal((await subscribe(subscription("dead"))).status, 200);
  const host = (body: object) => ok(`/games/${code}/host`, { token: hostToken, ...body });
  await host({ type: "openPicking" });
  await ok(`/games/${code}/act`, { token, type: "pick", empire: "rome" });
  await host({ type: "start" });
  const before = pushes.length;
  await host({ type: "nudge" });
  assert.equal(pushes.length, before);
});

test("guessing the host password gets slowed down", async () => {
  const { post } = await run();
  for (let i = 0; i < 8; i++) assert.equal((await post("/host/login", { password: "no" })).status, 401);
  assert.equal((await post("/host/login", { password: "secret" })).status, 429);
});

test("someone can come back on another phone once the host agrees", async () => {
  const { base, ok, post, view } = await run();
  const { code, hostToken } = await ok("/host/games", { password: "secret", config });
  const host = (body: object) => ok(`/games/${code}/host`, { token: hostToken, ...body });
  const old = await ok(`/games/${code}/join`, { name: "Ann" });
  await host({ type: "openPicking" });
  await ok(`/games/${code}/act`, { token: old.token, type: "pick", empire: "rome" });
  await host({ type: "start" });

  const socket = new WebSocket(`${base.replace("http", "ws").replace("/api", "")}/ws?code=${code}`);
  const messages: any[] = [];
  socket.on("message", (data) => messages.push(JSON.parse(String(data))));
  const until = async (check: () => boolean) => {
    for (let i = 0; !check(); i++) {
      assert.ok(i < 100, "timed out");
      await new Promise((done) => setTimeout(done, 10));
    }
  };
  await until(() => socket.readyState === WebSocket.OPEN);
  socket.send(old.token);
  await until(() => messages.at(-1)?.people?.[0].online === true);

  const fresh = await ok(`/games/${code}/rejoin`, { name: " ANN " });
  const status = async () => (await ok(`/games/${code}/rejoin-status`, { token: fresh.token })).status;
  const confirm = (token: string) => post(`/games/${code}/act`, { token, type: "confirm", turn: 1, phase: 0 });
  assert.equal(await status(), "waiting");
  assert.equal((await confirm(fresh.token)).status, 401);
  await host({ type: "refuseRejoin", person: old.id });
  assert.equal(await status(), "refused");

  const again = await ok(`/games/${code}/rejoin`, { name: "Ann" });
  await host({ type: "allowRejoin", person: old.id });
  await until(() => messages.some((m) => m.signedOut));
  assert.equal((await confirm(old.token)).status, 401);
  assert.equal((await confirm(again.token)).status, 200);
  assert.equal((await view(code)).people[0]!.empire, "rome");
  socket.close();
  await until(() => socket.readyState === WebSocket.CLOSED);
});

test("stopping the server disconnects open screens, so they can find the new one", async () => {
  const { base, ok, stop } = await run();
  const { code } = await ok("/host/games", { password: "secret", config });
  const socket = new WebSocket(`${base.replace("http", "ws").replace("/api", "")}/ws?code=${code}`);
  await new Promise((done) => socket.once("message", done));
  const closed = new Promise((done) => socket.once("close", done));
  await stop();
  await closed;
});
