import { empiresIn, MAX_CITIES, MAX_TOKENS, PHASES } from "../../shared/data.ts";
import { victimCount, getCalamity } from "../../shared/calamities.ts";
import { askedForStock, calamitiesIn, choicesFor, choosing, isEventStep } from "../../shared/resolution.ts";
import { lastSpace, mustGoBack, nextRequirement, waitingFor, type Player, type PublicGame } from "../../shared/game.ts";
import { createService, HttpError, type StoredGame } from "../../shared/service.ts";
import { ApiError } from "./api.ts";

// Stands in for the server in the trial version. Games live in this browser's storage,
// and other tabs of the same browser follow along.

const PREFIX = "game:";
const KEEP = 6;
const games = new Map<string, StoredGame>();
const seen = new Map<string, string>();

/** Picks up a game that another tab has changed. */
function load(key: string): StoredGame | undefined {
  const code = key.slice(PREFIX.length);
  const text = localStorage.getItem(key);
  if (text === null) games.delete(code);
  else if (text !== seen.get(code)) {
    seen.set(code, text);
    games.set(code, JSON.parse(text) as StoredGame);
  }
  return games.get(code);
}

function save(game: StoredGame) {
  const text = JSON.stringify(game);
  games.set(game.code, game);
  seen.set(game.code, text);
  const others = [...games.values()].filter((g) => g !== game).sort((a, b) => b.createdAt - a.createdAt);
  for (const old of others.slice(KEEP - 1)) {
    games.delete(old.code);
    for (const kind of [PREFIX, "robots:", "seat:", "host:"]) localStorage.removeItem(kind + old.code);
  }
  localStorage.setItem(PREFIX + game.code, text);
}

const service = createService({
  games,
  save,
  hostPassword: "",
  same: (a, b) => a === b,
  pusher: { publicKey: "", send: async () => true },
});

for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) load(key);
window.addEventListener("storage", (event) => {
  if (!event.key?.startsWith(PREFIX)) return;
  const game = load(event.key);
  if (game) service.broadcast(game);
});

function request(path: string, body?: unknown): unknown {
  const code = /^\/games\/([A-Za-z]{5})/.exec(path)?.[1]?.toUpperCase();
  if (code) load(PREFIX + code);
  return service.api(body ? "POST" : "GET", `/api${path}`, (body ?? {}) as Record<string, unknown>, "");
}

export async function localCall<T>(path: string, body?: unknown): Promise<T> {
  try {
    return structuredClone(request(path, body)) as T;
  } catch (e) {
    throw e instanceof HttpError ? new ApiError(e.status, e.message) : e;
  }
}

export function localConnect(code: string, token: string | undefined, onMessage: (message: string) => void) {
  load(PREFIX + code);
  const connection = service.connect(code, { send: onMessage });
  if (connection && token) connection.identify(token);
  return connection;
}

// --- Simulated players ---

const robotsOf = (code: string): string[] => JSON.parse(localStorage.getItem(`robots:${code}`) ?? "[]");
const between = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

export const roomFor = (game: PublicGame) => empiresIn(game.config.sets).length - game.people.length;

export async function addRobots(code: string, count: number): Promise<void> {
  const robots = robotsOf(code);
  for (let i = 0; i < count; i++) {
    const { id } = await localCall<{ id: string }>(`/games/${code}/join`, { name: `Bot ${robots.length + 1}` });
    robots.push(id);
  }
  localStorage.setItem(`robots:${code}`, JSON.stringify(robots));
}

function answer(p: Player, game: StoredGame): object {
  const { config, state } = game;
  if (isEventStep(state)) {
    if (askedForStock(state).includes(p.empire)) return { stock: between(0, 30) };
    const chooser = choosing(state);
    if (chooser?.empire === p.empire)
      return { victims: choicesFor(state, chooser).sort(() => Math.random() - 0.5).slice(0, victimCount(getCalamity(chooser.id), state.players.length)) };
    return { back: 1 };
  }
  switch (PHASES[state.phase]!.input) {
    case "census":
      return { value: clamp(6 + state.turn * 4 + between(-6, 6), MAX_TOKENS) };
    case "cities":
      return { value: clamp(Math.floor(state.turn * 0.8) + between(0, 2), MAX_CITIES) };
    case "calamities": {
      // About as many as a real game has, for the number of cards that are dealt.
      const open = calamitiesIn(state);
      const others = state.players.filter((x) => x !== p);
      const held = Math.random() < p.cities * 0.07 ? [open[between(0, open.length - 1)]!] : [];
      return { held: held.map(({ id }) => ({ id, from: others[between(0, others.length - 1)]?.empire ?? null })) };
    }
    case "ast": {
      if (mustGoBack(p, config)) return { choice: "back" };
      const canAdvance = p.ast < lastSpace(p.empire, config) && p.cities >= nextRequirement(p, config).cities;
      return { choice: canAdvance ? "advance" : "stay" };
    }
  }
  return {};
}

/** Lets some of the simulated players do what the game is waiting for. They pick empires after the real people. */
export function moveRobots(code: string): void {
  const game = load(PREFIX + code);
  const ids = new Set(robotsOf(code));
  if (!game || ids.size === 0) return;
  const { state, config } = game;
  const act = (token: string, body: object) => request(`/games/${code}/act`, { token, ...body });
  if (state.status === "picking") {
    if (game.members.some((m) => !ids.has(m.id) && !m.empire)) return;
    const robot = game.members.find((m) => ids.has(m.id) && !m.empire);
    const free = config.empires.filter((e) => !game.members.some((m) => m.empire === e));
    if (robot && free.length > 0) act(robot.token, { type: "pick", empire: free[between(0, free.length - 1)] });
    return;
  }
  // The host deals the cards, and nobody plays during a break.
  if (state.step === "deal" || state.break) return;
  const { turn, phase } = state;
  const waiting = waitingFor(state, config).flatMap((p) => {
    const member = game.members.find((m) => m.empire === p.empire && ids.has(m.id));
    return member ? [{ p, member }] : [];
  });
  for (const { p, member } of waiting.slice(0, Math.ceil(waiting.length / 3)))
    act(member.token, { type: "confirm", turn, phase, ...answer(p, game) });
}
