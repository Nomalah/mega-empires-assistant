import { empiresIn, PHASES, SETS } from "./data.ts";
import * as rules from "./game.ts";
import { RuleError, type Config, type GameState, type Person, type PublicGame } from "./game.ts";
import * as resolution from "./resolution.ts";
import { getCalamity } from "./calamities.ts";
import { parseSubscription, type Pusher, type PushSubscription } from "./push.ts";
import { setupFor } from "./setups.ts";

export interface Member extends Person {
  token: string;
  subscriptions: PushSubscription[];
  /** Token of another phone that asked to take this person's place. It only works once the host agrees. */
  rejoinToken?: string;
}

export interface StoredGame {
  code: string;
  hostToken: string;
  createdAt: number;
  config: Config;
  state: GameState;
  /** Earlier states, newest last, so the host can go back. */
  history: GameState[];
  members: Member[];
  /** Where to notify the game masters. */
  hostSubscriptions?: PushSubscription[];
}

export interface Options {
  games: Map<string, StoredGame>;
  save: (game: StoredGame) => void;
  hostPassword: string;
  /** Compares two secrets. */
  same: (a: string, b: string) => boolean;
  pusher: Pusher;
}

/** One open screen. It gets the whole game as JSON every time something changes. */
export interface Connection {
  send: (message: string) => void;
}

export type Body = Record<string, unknown>;
export type Service = ReturnType<typeof createService>;

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const HISTORY = 60;
const MAX_PEOPLE = 60;
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
const TOKEN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function random(length: number, letters = TOKEN_LETTERS): string {
  // Bytes past the last whole multiple are skipped, so that every letter is equally likely.
  const limit = 256 - (256 % letters.length);
  let text = "";
  while (text.length < length)
    for (const byte of crypto.getRandomValues(new Uint8Array(length)))
      if (byte < limit && text.length < length) text += letters[byte % letters.length];
  return text;
}

/**
 * Everything the app does with games. It knows nothing about HTTP or files, so the Node server
 * and the trial version inside a browser both run on it.
 */
export function createService({ games, save, hostPassword, same, pusher }: Options) {
  /** Open connections by game, each with the id of the member it belongs to once it has said so. */
  const connections = new Map<string, Map<Connection, string | null>>();
  /** Recent wrong passwords by address, to slow down guessing. */
  const failures = new Map<string, { count: number; until: number }>();

  const view = (game: StoredGame, viewer?: Member): PublicGame => ({
    ...game.state,
    ...resolution.visibleCalamities(game.state, viewer?.empire ?? null),
    code: game.code,
    config: game.config,
    people: game.members.map((m) => ({
      id: m.id,
      name: m.name,
      empire: m.empire,
      online: [...(connections.get(game.code)?.values() ?? [])].includes(m.id),
      push: m.subscriptions.length > 0,
      rejoining: m.rejoinToken !== undefined,
      ...(m.help && { help: m.help }),
    })),
    canGoBack: game.history.length > 0,
    now: Date.now(),
  });

  function broadcast(game: StoredGame): void {
    const everyone = JSON.stringify(view(game));
    for (const [connection, id] of connections.get(game.code) ?? []) {
      // Players see their own calamities before others do.
      const member = game.state.calamities && id ? game.members.find((m) => m.id === id) : undefined;
      connection.send(member ? JSON.stringify(view(game, member)) : everyone);
    }
  }

  function commit(game: StoredGame): void {
    save(game);
    broadcast(game);
  }

  /** Tells a person's phones that they no longer hold a place in the game. */
  function signOut(game: StoredGame, member: Member): void {
    const group = connections.get(game.code);
    for (const [connection, owner] of group ?? []) {
      if (owner !== member.id) continue;
      group!.set(connection, null);
      connection.send(JSON.stringify({ signedOut: true }));
    }
  }

  function getGame(code: unknown): StoredGame {
    const game = typeof code === "string" ? games.get(code.toUpperCase()) : undefined;
    if (!game) throw new HttpError(404, "There's no game with that code.");
    return game;
  }

  // --- Notifications ---

  function notify(game: StoredGame, empires: string[], title: string, body: (empire: string) => string): void {
    for (const member of game.members)
      if (member.empire && empires.includes(member.empire)) notifyMember(game, member, title, body(member.empire));
  }

  function notifyHosts(game: StoredGame, title: string, body: string): void {
    for (const subscription of game.hostSubscriptions ?? []) {
      void pusher.send(subscription, { title, body, url: `/host/${game.code}` }).then((alive) => {
        if (alive) return;
        game.hostSubscriptions = game.hostSubscriptions?.filter((s) => s !== subscription);
        commit(game);
      });
    }
  }

  function subscribe(list: PushSubscription[], value: unknown, most: number): PushSubscription[] {
    const subscription = parseSubscription(value);
    if (!subscription) throw new RuleError("This browser's notifications aren't supported.");
    return [...list.filter((s) => s.endpoint !== subscription.endpoint), subscription].slice(-most);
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

  /** Notifies everyone the game is waiting for, except those it was already waiting for. */
  function notifyWaiting(game: StoredGame, already: string[] = []): void {
    const { state, config } = game;
    const phase = PHASES[state.phase]!;
    const waiting = rules.waitingFor(state, config).map((p) => p.empire).filter((empire) => !already.includes(empire));
    if (rules.isOrderedMovement(state, config)) return notify(game, waiting, "Your turn to move", () => phase.todo);
    if (resolution.isEventStep(state)) return notifyEvent(game, waiting);
    if (state.step === "deal") {
      if (already.length > 0) return;
      return notify(game, state.players.filter((p) => p.cities > 0).map((p) => p.empire), "Trade cards are being dealt", () => "Your phone shows who is just before you. Don't trade yet.");
    }
    if (rules.isBuying(state)) return notify(game, waiting, "Your turn to buy trade cards", () => `${rules.todo(state)} Don't trade yet.`);
    if (state.tradeEndsAt !== undefined) {
      const minutes = Math.round((state.tradeEndsAt - Date.now()) / 60_000);
      return notify(game, state.players.map((p) => p.empire), "Start trading", () => `You have ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`);
    }
    if (phase.input === "ast")
      return notify(game, waiting, "Does your A.S.T. marker move?", (empire) => `Check whether you have ${rules.nextRequirement(rules.findPlayer(state, empire), config).also}.`);
    const order = rules.movementOrder(state.players).map((p) => p.empire);
    notify(game, waiting, `Turn ${state.turn}: ${phase.name}`, (empire) =>
      state.phase === rules.MOVEMENT_PHASE
        ? `You are number ${order.indexOf(empire) + 1} of ${order.length} in movement order. ${phase.todo}`
        : phase.todo,
    );
  }

  /** Tells the players involved in a tax revolt or calamity what it wants from them. */
  function notifyEvent(game: StoredGame, waiting: string[]): void {
    const { state } = game;
    const calamity = resolution.currentCalamity(state);
    const what = calamity?.name ?? (state.step === "revolts" ? "Tax revolt" : "Minor calamities");
    if (resolution.askedForStock(state).length > 0) return notify(game, waiting, what, () => "You're tied for the most cities in stock. Enter how many tokens you have in stock.");
    const chooser = resolution.choosing(state);
    const primary = new Set(resolution.currentHeld(state).map((h) => h.empire));
    notify(game, waiting, what, (empire) =>
      chooser ? "You have this calamity. Choose the other players it hits."
      : state.step === "revolts" ? "The app shows who takes over your cities."
      : state.step === "minor" ? resolution.currentHeld(state).filter((h) => h.empire === empire).map((h) => getCalamity(h.id).name).join(", ")
      : primary.has(empire) ? calamity!.text
      : `You were chosen. ${calamity!.others!.text}`,
    );
  }

  function nextPhase(game: StoredGame): void {
    const before = structuredClone(game.state);
    rules.advance(game.state, game.config, Date.now());
    game.history = [...game.history, before].slice(-HISTORY);
    begin(game);
  }

  /** Tells players about a new phase, or moves on at once if the app could answer for all of them. */
  function begin(game: StoredGame): void {
    const { state, config } = game;
    if (config.autoAdvance && rules.needsConfirm(state, config) && rules.waitingFor(state, config).length === 0) nextPhase(game);
    else notifyWaiting(game);
  }

  function confirm(game: StoredGame, empire: string, body: Body): void {
    const waiting = () => rules.waitingFor(game.state, game.config).map((p) => p.empire);
    const before = waiting();
    rules.confirm(game.state, game.config, empire, body);
    const after = waiting();
    // A player who has finished with one calamity can be needed for the next one.
    const event = resolution.isEventStep(game.state);
    if (after.length > 0) notifyWaiting(game, event ? before.filter((e) => e !== empire) : before);
    else if (game.config.autoAdvance) nextPhase(game);
  }

  /** Runs every second, to tell players when the time for trading is up. */
  function tick(): void {
    for (const game of games.values()) {
      const { state } = game;
      if (state.break) {
        if (state.break.over || state.break.until > Date.now()) continue;
        state.break.over = true;
        notify(game, state.players.map((p) => p.empire), "The break is over", () => "Come back to the table.");
        notifyHosts(game, "The break is over", "Press Carry on once everyone is back.");
        commit(game);
        continue;
      }
      if (state.status !== "playing" || state.tradeAlarm || state.tradeEndsAt === undefined || state.tradeEndsAt > Date.now()) continue;
      state.tradeAlarm = true;
      notify(game, state.players.map((p) => p.empire), "Trading time is up", () => "Finish the deal you're in, but don't start a new one.");
      commit(game);
    }
  }

  // --- People ---

  function addMember(game: StoredGame, rawName: unknown): Member {
    const name = typeof rawName === "string" ? rawName.trim().replace(/\s+/g, " ").slice(0, 24) : "";
    if (!name) throw new RuleError("Enter a name.");
    if (game.members.length >= MAX_PEOPLE) throw new RuleError("This game is full.");
    if (game.members.some((m) => m.name.toLowerCase() === name.toLowerCase()))
      throw new HttpError(422, "Someone in this game already has that name.");
    const member: Member = { id: random(8), token: random(32), name, empire: null, subscriptions: [] };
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
      member.subscriptions = subscribe(member.subscriptions, body.subscription, 3);
      return;
    }
    if (body.type === "help") {
      if (body.on !== true) delete member.help;
      else if (!member.help) {
        member.help = { by: null };
        const empire = member.empire ? ` (${rules.empireName(member.empire)})` : "";
        notifyHosts(game, `${member.name}${empire} needs help`, "Open the host view to say you're on your way.");
      }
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
        if (state.step === "deal") throw new RuleError("The dealer moves this on.");
        return confirm(game, member.empire, body);
      case "cities": {
        // Calamities change cities one after another, and the counts decide who gains from the next one.
        if (state.step !== "minor" && state.step !== "major") throw new RuleError("You can't change your cities now.");
        return rules.edit(state, config, member.empire, { cities: body.value });
      }
      case "unconfirm":
        return rules.unconfirm(state, config, member.empire);
      case "military":
        return rules.edit(state, config, member.empire, { military: body.on });
      case "wonder":
        return rules.edit(state, config, member.empire, { wonder: body.on });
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
        return begin(game);
      case "next":
        if (body.turn !== state.turn || body.phase !== state.phase || body.step !== state.step) throw new RuleError("The game has already moved on.");
        return nextPhase(game);
      case "addTime":
        return rules.addTradeTime(state, body.minutes, Date.now());
      case "back": {
        // Two game masters can press this at the same moment.
        if (body.turn !== state.turn || body.phase !== state.phase || body.step !== state.step) throw new RuleError("The game has already moved.");
        const previous = game.history.pop();
        if (!previous) throw new RuleError("There's nothing to go back to.");
        game.state = previous;
        // Clocks that ran in the meantime start again.
        game.state.phaseStartedAt = Date.now();
        return;
      }
      case "finish":
        game.history = [...game.history, structuredClone(state)].slice(-HISTORY);
        return rules.finish(state);
      case "showBoards":
        state.boards = body.on === true;
        return;
      case "moments":
        config.moments = body.on === true;
        return;
      case "break": {
        const starting = !state.break;
        rules.takeBreak(state, body.minutes, Date.now());
        const minutes = Number(body.minutes);
        if (starting) notify(game, state.players.map((p) => p.empire), "Break", () => `Back in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`);
        return;
      }
      case "endBreak":
        rules.endBreak(state, Date.now());
        return notify(game, state.players.map((p) => p.empire), "The game goes on", () => `${rules.phaseTitle(state).name}: ${rules.todo(state)}`);
      case "addCalamity":
        return resolution.addCalamity(state, body.empire, body.id);
      case "beneficiary":
        return resolution.setBeneficiary(state, body.victim, body.empire);
      case "skipEvent": {
        // Two game masters can press this at the same moment.
        const now = resolution.currentCalamity(state)?.id ?? resolution.currentRevolt(state)?.empire ?? state.step;
        if (!resolution.isEventStep(state) || body.event !== now) throw new RuleError("That is already over.");
        resolution.skipEvent(state);
        if (rules.waitingFor(state, config).length > 0) return notifyWaiting(game);
        if (config.autoAdvance) nextPhase(game);
        return;
      }
      case "undeal": {
        const p = rules.findPlayer(state, String(body.empire));
        if (state.step !== "deal" || p.cities === 0) throw new RuleError("Cards aren't being dealt now.");
        p.confirmed = false;
        return;
      }
      case "edit":
        return rules.edit(state, config, String(body.empire), (body.patch ?? {}) as Body);
      case "confirmFor":
        if (body.step !== undefined && (body.step !== state.step || body.turn !== state.turn)) throw new RuleError("The game has already moved on.");
        return confirm(game, String(body.empire), body);
      case "nudge":
        return notify(game, rules.waitingFor(state, config).map((p) => p.empire), "Everyone is waiting for you", () => {
          const phase = PHASES[state.phase]!;
          return `${phase.name}: ${rules.todo(state)}`;
        });
      case "subscribe":
        game.hostSubscriptions = subscribe(game.hostSubscriptions ?? [], body.subscription, 12);
        return;
      case "answerHelp": {
        const member = memberById(game, body.person);
        if (!member.help) throw new RuleError(`${member.name} doesn't need help anymore.`);
        if (member.help.by !== null) throw new RuleError(`${member.help.by} is already helping ${member.name}.`);
        const by = (typeof body.name === "string" && body.name.trim().slice(0, 24)) || "A game master";
        member.help = { by };
        return notifyMember(game, member, "Help is on the way", `${by} is coming to you.`);
      }
      case "endHelp":
        delete memberById(game, body.person).help;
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
      const code = random(5, CODE_LETTERS);
      if (!games.has(code)) return code;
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
      skipWithoutCities: v.skipWithoutCities === true,
      moments: v.moments !== false,
      tradeMinutes: v.tradeMinutes === undefined ? rules.DEFAULT_TRADE_MINUTES : (v.tradeMinutes as number),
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
        games: [...games.values()]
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
        hostToken: random(32),
        createdAt: Date.now(),
        config: parseConfig(body.config),
        state: rules.newLobby(),
        history: [],
        members: [],
      };
      save(game);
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
      member.rejoinToken = random(32);
      commit(game);
      return { token: member.rejoinToken, id: member.id };
    }
    if (match[2] === "rejoin-status") {
      const has = (t: string | undefined) => t !== undefined && same(t, given);
      return { status: game.members.some((m) => has(m.token)) ? "allowed" : game.members.some((m) => has(m.rejoinToken)) ? "waiting" : "refused" };
    }
    let viewer: Member | undefined;
    if (match[2] === "act") {
      const member = game.members.find((m) => same(m.token, given));
      if (!member) throw new HttpError(401, "You're no longer in this game. Join again.");
      playerAction(game, member, body);
      viewer = member;
    } else if (match[2] === "host") {
      if (!same(game.hostToken, given)) throw new HttpError(401, "Log in as the host again.");
      hostAction(game, body);
    } else throw new HttpError(404, "Not found.");
    commit(game);
    return view(game, viewer);
  }

  // --- Live updates ---

  /** Starts sending a game to a screen. Returns null when there's no such game. */
  function connect(code: string, connection: Connection) {
    const game = games.get(code.toUpperCase());
    if (!game) return null;
    const group = connections.get(game.code) ?? new Map<Connection, string | null>();
    connections.set(game.code, group.set(connection, null));
    // The game is looked up again each time, because the browser version replaces it when another tab changes it.
    const current = () => games.get(game.code) ?? game;
    connection.send(JSON.stringify(view(game)));
    return {
      /** A phone sends its token once, so the host can see who has the app open. */
      identify(given: string): void {
        const member = current().members.find((m) => same(m.token, given));
        if (!member) return connection.send(JSON.stringify({ signedOut: true }));
        group.set(connection, member.id);
        broadcast(current());
      },
      close(): void {
        const member = group.get(connection);
        group.delete(connection);
        if (member) broadcast(current());
      },
    };
  }

  return { api, broadcast, connect, tick };
}
