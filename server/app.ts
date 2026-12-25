import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { empiresIn, PHASES, SETS } from "../shared/data.ts";
import * as rules from "../shared/game.ts";
import { RuleError, type Config, type PublicGame } from "../shared/game.ts";
import { setupFor } from "../shared/setups.ts";
import { parseSubscription, type Pusher } from "./push.ts";
import { Store, type Member, type StoredGame } from "./store.ts";

export interface Options {
  dataDir: string;
  webDir: string;
  hostPassword: string;
  pusher: Pusher;
}

export interface App {
  server: Server;
  /** Closes every connection too. Phones and the projector reconnect once a new server is up. */
  stop: () => Promise<void>;
}

type Body = Record<string, unknown>;

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const HISTORY = 60;
const MAX_PEOPLE = 60;
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

const token = () => randomBytes(24).toString("base64url");
const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** The nearest proxy adds the last entry, so earlier ones can't be trusted. */
const clientAddress = (req: IncomingMessage) =>
  String(req.headers["x-forwarded-for"] ?? "").split(",").at(-1)!.trim() || (req.socket.remoteAddress ?? "");

export function createApp({ dataDir, webDir, hostPassword, pusher }: Options): App {
  const store = new Store(dataDir);
  /** Open connections by game, each with the member it belongs to once it has said so. */
  const sockets = new Map<string, Map<WebSocket, Member | null>>();
  /** Recent wrong passwords by address, to slow down guessing. */
  const failures = new Map<string, { count: number; until: number }>();

  const view = (game: StoredGame): PublicGame => ({
    ...game.state,
    code: game.code,
    config: game.config,
    people: game.members.map((m) => ({
      id: m.id,
      name: m.name,
      empire: m.empire,
      online: [...(sockets.get(game.code)?.values() ?? [])].includes(m),
      push: m.subscriptions.length > 0,
      rejoining: m.rejoinToken !== undefined,
    })),
    canGoBack: game.history.length > 0,
  });

  function broadcast(game: StoredGame): void {
    const message = JSON.stringify(view(game));
    for (const socket of sockets.get(game.code)?.keys() ?? []) socket.send(message);
  }

  function commit(game: StoredGame): void {
    store.save(game);
    broadcast(game);
  }

  /** Tells a person's phones that they no longer hold a place in the game. */
  function signOut(game: StoredGame, member: Member): void {
    const group = sockets.get(game.code);
    for (const [socket, owner] of group ?? []) {
      if (owner !== member) continue;
      group!.set(socket, null);
      socket.send(JSON.stringify({ signedOut: true }));
    }
  }

  function getGame(code: unknown): StoredGame {
    const game = typeof code === "string" ? store.games.get(code.toUpperCase()) : undefined;
    if (!game) throw new HttpError(404, "There's no game with that code.");
    return game;
  }

  // --- Notifications ---

  function notify(game: StoredGame, empires: string[], title: string, body: (empire: string) => string): void {
    for (const member of game.members)
      if (member.empire && empires.includes(member.empire)) notifyMember(game, member, title, body(member.empire));
  }

  function notifyMember(game: StoredGame, member: Member, title: string, body: string): void {
    const message = { title, body, url: `/play/${game.code}` };
    for (const subscription of member.subscriptions) {
      void pusher.send(subscription, message).then((alive) => {
        if (alive) return;
        member.subscriptions = member.subscriptions.filter((s) => s !== subscription);
        commit(game);
      });
    }
  }

  function notifyWaiting(game: StoredGame): void {
    const { state, config } = game;
    const phase = PHASES[state.phase]!;
    const waiting = rules.waitingFor(state, config).map((p) => p.empire);
    if (rules.isOrderedMovement(state, config)) {
      notify(game, waiting, "Your turn to move", () => phase.todo);
      return;
    }
    const order = rules.movementOrder(state.players).map((p) => p.empire);
    notify(game, waiting, `Turn ${state.turn}: ${phase.name}`, (empire) =>
      state.phase === rules.MOVEMENT_PHASE
        ? `You are number ${order.indexOf(empire) + 1} of ${order.length} in movement order. ${phase.todo}`
        : phase.todo,
    );
  }

  function nextPhase(game: StoredGame): void {
    const before = structuredClone(game.state);
    rules.advance(game.state, game.config, Date.now());
    game.history = [...game.history, before].slice(-HISTORY);
    notifyWaiting(game);
  }

  function afterConfirm(game: StoredGame): void {
    if (rules.waitingFor(game.state, game.config).length > 0) {
      if (rules.isOrderedMovement(game.state, game.config)) notifyWaiting(game);
    } else if (game.config.autoAdvance) nextPhase(game);
  }

  // --- People ---

  function addMember(game: StoredGame, rawName: unknown): Member {
    const name = typeof rawName === "string" ? rawName.trim().replace(/\s+/g, " ").slice(0, 24) : "";
    if (!name) throw new RuleError("Enter a name.");
    if (game.members.length >= MAX_PEOPLE) throw new RuleError("This game is full.");
    if (game.members.some((m) => m.name.toLowerCase() === name.toLowerCase()))
      throw new HttpError(422, "Someone in this game already has that name.");
    const member: Member = { id: randomBytes(6).toString("hex"), token: token(), name, empire: null, subscriptions: [] };
    game.members.push(member);
    return member;
  }

  function pickEmpire(game: StoredGame, member: Member, empire: unknown): void {
    if (empire === null) {
      member.empire = null;
      return;
    }
    if (game.state.status === "lobby") throw new RuleError("The host hasn't opened empire selection yet.");
    const open = game.state.status === "picking" ? game.config.empires : game.state.players.map((p) => p.empire);
    if (typeof empire !== "string" || !open.includes(empire)) throw new RuleError("That empire isn't in this game.");
    const holder = game.members.find((m) => m.empire === empire);
    if (holder && holder !== member) throw new RuleError(`${holder.name} already has ${rules.empireName(empire)}.`);
    member.empire = empire;
  }

  /** Puts these empires in play, and frees anyone who had picked another one. */
  function setInPlay(game: StoredGame, empires: string[]): void {
    game.config.empires = empires;
    for (const member of game.members) if (member.empire && !empires.includes(member.empire)) member.empire = null;
  }

  function applySetup(game: StoredGame): void {
    const available = empiresIn(game.config.sets).length;
    const people = game.members.length;
    if (people > available) throw new RuleError(`These sets have ${available} empires, but ${people} people are here. Add a set.`);
    setInPlay(game, setupFor(game.config.sets, people).empires);
  }

  function memberById(game: StoredGame, id: unknown): Member {
    const member = game.members.find((m) => m.id === id);
    if (!member) throw new RuleError("That person has left the game.");
    return member;
  }

  // --- Actions ---

  function playerAction(game: StoredGame, member: Member, body: Body): void {
    const { state, config } = game;
    if (body.type === "subscribe") {
      const subscription = parseSubscription(body.subscription);
      if (!subscription) throw new RuleError("This browser's notifications aren't supported.");
      member.subscriptions = [
        ...member.subscriptions.filter((s) => s.endpoint !== subscription.endpoint),
        subscription,
      ].slice(-3);
      return;
    }
    if (body.type === "pick") {
      if (state.status !== "picking" && member.empire) throw new RuleError("The game has started. Ask the host to change your empire.");
      return pickEmpire(game, member, body.empire);
    }
    if (body.type === "leave") {
      game.members = game.members.filter((m) => m !== member);
      return;
    }
    if (!member.empire) throw new RuleError("Pick an empire first.");
    switch (body.type) {
      case "confirm":
        // The phase guards against a tap that arrives just after the game has moved on.
        if (body.turn !== state.turn || body.phase !== state.phase) throw new RuleError("The game has moved on to the next phase.");
        rules.confirm(state, config, member.empire, body);
        return afterConfirm(game);
      case "unconfirm":
        rules.findPlayer(state, member.empire).confirmed = false;
        return;
      case "military":
        return rules.edit(state, config, member.empire, { military: body.on });
    }
    throw new HttpError(400, "Unknown action.");
  }

  function hostAction(game: StoredGame, body: Body): void {
    const { state, config } = game;
    switch (body.type) {
      case "openPicking":
        if (state.status !== "lobby") throw new RuleError("Empire selection is already open.");
        applySetup(game);
        state.status = "picking";
        for (const member of game.members) notifyMember(game, member, "Pick your empire", "Everyone's here. Choose the empire you want to play.");
        return;
      case "setSets": {
        if (state.status !== "lobby" && state.status !== "picking") throw new RuleError("The game has started.");
        const next = { ...config, sets: parseSets(body.sets) };
        next.empires = empiresIn(next.sets).map((e) => e.id);
        rules.checkConfig(next);
        game.config = next;
        if (state.status === "picking") applySetup(game);
        return;
      }
      case "applySetup":
        if (state.status !== "picking") throw new RuleError("Empire selection isn't open.");
        return applySetup(game);
      case "setInPlay": {
        if (state.status !== "picking") throw new RuleError("Empire selection isn't open.");
        const available = empiresIn(config.sets).map((e) => e.id);
        if (!available.includes(String(body.empire))) throw new RuleError("That empire isn't in these sets.");
        return setInPlay(game, available.filter((id) => (id === body.empire ? body.on === true : config.empires.includes(id))));
      }
      case "start":
        rules.start(state, config, new Set(game.members.flatMap((m) => m.empire ?? [])), Date.now());
        return notifyWaiting(game);
      case "next":
        if (body.turn !== state.turn || body.phase !== state.phase) throw new RuleError("The game has already moved on.");
        return nextPhase(game);
      case "back": {
        const previous = game.history.pop();
        if (!previous) throw new RuleError("There's nothing to go back to.");
        game.state = previous;
        return;
      }
      case "finish":
        if (state.status !== "playing") throw new RuleError("The game isn't running.");
        game.history = [...game.history, structuredClone(state)].slice(-HISTORY);
        state.status = "finished";
        return;
      case "edit":
        return rules.edit(state, config, String(body.empire), (body.patch ?? {}) as Body);
      case "confirmFor":
        rules.confirm(state, config, String(body.empire), body);
        return afterConfirm(game);
      case "nudge":
        return notify(game, rules.waitingFor(state, config).map((p) => p.empire), "Everyone is waiting for you", () => {
          const phase = PHASES[state.phase]!;
          return `${phase.name}: ${phase.todo}`;
        });
      case "addPerson":
        addMember(game, body.name);
        return;
      case "assign":
        return pickEmpire(game, memberById(game, body.person), body.empire);
      case "remove": {
        const member = memberById(game, body.person);
        signOut(game, member);
        game.members = game.members.filter((m) => m !== member);
        return;
      }
      case "allowRejoin": {
        const member = memberById(game, body.person);
        if (!member.rejoinToken) throw new RuleError("Nobody is waiting to rejoin as that person.");
        signOut(game, member);
        member.token = member.rejoinToken;
        member.subscriptions = [];
        delete member.rejoinToken;
        return;
      }
      case "refuseRejoin":
        delete memberById(game, body.person).rejoinToken;
        return;
    }
    throw new HttpError(400, "Unknown action.");
  }

  function checkPassword(password: unknown, address: string): void {
    const failed = failures.get(address);
    if (failed && failed.count >= 8 && failed.until > Date.now())
      throw new HttpError(429, "Too many wrong passwords. Try again in a minute.");
    if (typeof password === "string" && same(password, hostPassword)) {
      failures.delete(address);
      return;
    }
    const count = failed && failed.until > Date.now() ? failed.count + 1 : 1;
    if (failures.size > 1000) failures.clear();
    failures.set(address, { count, until: Date.now() + 60_000 });
    throw new HttpError(401, "That password isn't right.");
  }

  function newCode(): string {
    for (;;) {
      const code = Array.from({ length: 5 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
      if (!store.games.has(code)) return code;
    }
  }

  const parseSets = (value: unknown) => SETS.map((s) => s.id).filter((id) => Array.isArray(value) && value.includes(id));

  function parseConfig(value: unknown): Config {
    const v = (value ?? {}) as Partial<Record<keyof Config, unknown>>;
    if (!Array.isArray(v.confirm))
      throw new HttpError(400, "The game setup isn't valid.");
    const sets = parseSets(v.sets);
    const config: Config = {
      sets,
      empires: empiresIn(sets).map((e) => e.id),
      expert: v.expert === true,
      confirm: v.confirm.map((c) => c === true),
      movement: v.movement === "ordered" ? "ordered" : "together",
      autoAdvance: v.autoAdvance === true,
    };
    rules.checkConfig(config);
    return config;
  }

  function api(method: string, path: string, body: Body, address: string): unknown {
    if (method === "GET" && path === "/api/health") return { ok: true };
    if (method === "GET" && path === "/api/push-key") return { key: pusher.publicKey };
    if (method === "POST" && path === "/api/host/login") {
      checkPassword(body.password, address);
      return {
        games: [...store.games.values()]
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 10)
          .map((g) => ({
            code: g.code,
            hostToken: g.hostToken,
            createdAt: g.createdAt,
            status: g.state.status,
            turn: g.state.turn,
            people: g.members.length,
          })),
      };
    }
    if (method === "POST" && path === "/api/host/games") {
      checkPassword(body.password, address);
      const game: StoredGame = {
        code: newCode(),
        hostToken: token(),
        createdAt: Date.now(),
        config: parseConfig(body.config),
        state: rules.newLobby(),
        history: [],
        members: [],
      };
      store.save(game);
      return { code: game.code, hostToken: game.hostToken };
    }
    const match = /^\/api\/games\/([A-Za-z]{5})(?:\/(join|rejoin|rejoin-status|act|host))?$/.exec(path);
    if (!match) throw new HttpError(404, "Not found.");
    const game = getGame(match[1]);
    if (method === "GET" && !match[2]) return view(game);
    if (method !== "POST") throw new HttpError(405, "Method not allowed.");
    const given = typeof body.token === "string" ? body.token : "";
    if (match[2] === "join") {
      const member = addMember(game, body.name);
      commit(game);
      return { token: member.token, id: member.id };
    }
    if (match[2] === "rejoin") {
      const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ").toLowerCase() : "";
      const member = game.members.find((m) => m.name.toLowerCase() === name);
      if (!member) throw new RuleError("Nobody in this game has that name.");
      member.rejoinToken = token();
      commit(game);
      return { token: member.rejoinToken, id: member.id };
    }
    if (match[2] === "rejoin-status") {
      const has = (t: string | undefined) => t !== undefined && same(t, given);
      return { status: game.members.some((m) => has(m.token)) ? "allowed" : game.members.some((m) => has(m.rejoinToken)) ? "waiting" : "refused" };
    }
    if (match[2] === "act") {
      const member = game.members.find((m) => same(m.token, given));
      if (!member) throw new HttpError(401, "You're no longer in this game. Join again.");
      playerAction(game, member, body);
    } else if (match[2] === "host") {
      if (!same(game.hostToken, given)) throw new HttpError(401, "Log in as the host again.");
      hostAction(game, body);
    } else throw new HttpError(404, "Not found.");
    commit(game);
    return view(game);
  }

  // --- HTTP ---

  async function readBody(req: IncomingMessage): Promise<Body> {
    if (req.method !== "POST") return {};
    if (!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415, "Send JSON.");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > 16_384) throw new HttpError(413, "That request is too large.");
      chunks.push(chunk);
    }
    try {
      const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Body;
    } catch {}
    throw new HttpError(400, "That isn't valid JSON.");
  }

  async function serveFile(path: string, res: ServerResponse): Promise<void> {
    const isPage = extname(path) === "";
    const file = isPage ? "index.html" : normalize(path);
    try {
      const data = await readFile(join(webDir, file));
      res.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": file.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : file.startsWith("/graphics/")
            ? "public, max-age=86400"
            : "no-cache",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      });
      res.end(data);
    } catch {
      res.writeHead(404).end("Not found");
    }
  }

  const server = createServer(async (req, res) => {
    const path = URL.parse(req.url ?? "/", "http://localhost")?.pathname ?? "/";
    if (!path.startsWith("/api/")) return serveFile(path, res);
    const reply = (status: number, value: unknown) =>
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(value));
    try {
      reply(200, api(req.method ?? "GET", path, await readBody(req), clientAddress(req)));
    } catch (error) {
      if (error instanceof HttpError) reply(error.status, { error: error.message });
      else if (error instanceof RuleError) reply(409, { error: error.message });
      else {
        console.error(error);
        reply(500, { error: "Something went wrong on the server." });
      }
    }
  });

  // --- Live updates ---

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const alive = new WeakSet<WebSocket>();
  server.on("upgrade", (req, socket, head) => {
    const url = URL.parse(req.url ?? "/", "http://localhost");
    const game = store.games.get(url?.searchParams.get("code")?.toUpperCase() ?? "");
    if (url?.pathname !== "/ws" || !game) {
      socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const group = sockets.get(game.code) ?? new Map<WebSocket, Member | null>();
      sockets.set(game.code, group.set(ws, null));
      alive.add(ws);
      ws.on("pong", () => alive.add(ws));
      ws.on("error", () => ws.terminate());
      ws.on("close", () => {
        const member = group.get(ws);
        group.delete(ws);
        if (member) broadcast(game);
      });
      // A phone sends its token once, so the host can see who has the app open.
      ws.on("message", (data) => {
        const member = game.members.find((m) => same(m.token, String(data)));
        if (!member) return ws.send(JSON.stringify({ signedOut: true }));
        group.set(ws, member);
        broadcast(game);
      });
      ws.send(JSON.stringify(view(game)));
    });
  });
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.delete(ws)) ws.terminate();
      else {
        ws.ping();
        // Browsers can't see protocol pings, and phones use these to notice a dead connection.
        ws.send('{"ping":true}');
      }
    }
  }, 25_000);

  const stop = () =>
    new Promise<void>((done) => {
      clearInterval(heartbeat);
      server.close(() => done());
      server.closeAllConnections();
      // The server doesn't count these as its own, and would wait for them forever.
      for (const ws of wss.clients) ws.terminate();
    });

  return { server, stop };
}
