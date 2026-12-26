import { useEffect, useRef, useState } from "preact/hooks";
import { empiresIn, ERAS, MAX_CITIES, MAX_TOKENS, PHASES, SETS } from "../../shared/data.ts";
import { astCities, empireName, eraAt, lastSpace, isBuying, nextRequirement, phaseTitle, TRADE_CARDS_PHASE, waitingFor, type Player, type PublicGame } from "../../shared/game.ts";
import { call, getHostName, getHostToken, useAction, useGame } from "./api.ts";
import { setupFor } from "../../shared/setups.ts";
import { link, PROJECTOR_TAB } from "./env.ts";
import { EmpireMap } from "./EmpireMap.tsx";
import { canPush, turnOnPush } from "./push.ts";
import { ring, TradeTimer } from "./Timer.tsx";
import { Bar, GameStatus, Problem, Steps } from "./ui.tsx";

export type HostAct = (body: object) => Promise<boolean>;

export function useHost(code: string) {
  const token = getHostToken(code);
  const { busy, error, run } = useAction();
  const act: HostAct = (body) => run(() => call(`/games/${code}/host`, { token, ...body }));
  return { isHost: !!token, busy, error, act };
}

/** The buttons that move a game along. */
export function HostButtons({ game, busy, act }: { game: PublicGame; busy: boolean; act: HostAct }) {
  const picked = game.people.filter((p) => p.empire).length;
  const waiting = waitingFor(game, game.config).length;
  const at = { turn: game.turn, phase: game.phase, step: game.step };
  const trading = game.tradeEndsAt !== undefined;
  if (game.status === "lobby")
    return (
      <button class="primary" disabled={busy || game.people.length === 0} onClick={() => void act({ type: "openPicking" })}>
        Everyone's here
      </button>
    );
  if (game.status === "picking")
    return <button class="primary" disabled={busy || picked === 0} onClick={() => void act({ type: "start" })}>Start with {picked} {picked === 1 ? "player" : "players"}</button>;
  return (
    <>
      {game.status === "playing" && trading && (
        <>
          <TradeTimer game={game} onEnd={() => ring()} />
          <button disabled={busy} onClick={() => void act({ type: "addTime", minutes: -1 })}>−1 min</button>
          <button disabled={busy} onClick={() => void act({ type: "addTime", minutes: 1 })}>+1 min</button>
          <button disabled={busy} onClick={() => void act({ type: "addTime", minutes: 5 })}>+5 min</button>
        </>
      )}
      {game.canGoBack && <button disabled={busy} onClick={() => void act({ type: "back", ...at })}>Go back</button>}
      {waiting > 0 && !__TRIAL__ && <button disabled={busy} onClick={() => void act({ type: "nudge" })}>Remind {waiting}</button>}
      {game.status === "playing" && (
        <button class={waiting ? "" : "primary"} disabled={busy} onClick={() => void act({ type: "next", ...at })}>
          {trading ? "End trading" : isBuying(game) ? "Start trading" : game.phase === TRADE_CARDS_PHASE ? "Cards are dealt" : waiting ? `Go on without ${waiting}` : "Next phase"}
        </button>
      )}
    </>
  );
}

/** How the empires in play compare with the rulebooks' setup for this many people. */
export function SetupNote({ game, busy, act }: { game: PublicGame; busy: boolean; act: HostAct }) {
  const { sets, empires } = game.config;
  const count = game.people.length;
  const setup = setupFor(sets, count);
  const matches = setup.empires.length === empires.length && setup.empires.every((e) => empires.includes(e));
  return (
    <div class="setup-note">
      <p>
        {empires.length} empires for {count} {count === 1 ? "player" : "players"}.{" "}
        {empires.length > count ? `Click ${empires.length - count} on the map to take out of play.` : "Click an empire to take it out of play or bring it back."}
      </p>
      {!matches && setup.official && <button disabled={busy} onClick={() => void act({ type: "applySetup" })}>Use the rulebook's setup</button>}
    </div>
  );
}

/** The host's map. Clicking a free empire takes it out of play or brings it back. */
export function HostMap({ game, busy, act }: { game: PublicGame; busy: boolean; act?: HostAct }) {
  return (
    <EmpireMap
      game={game}
      highlight="taken"
      canTap={(empire) => !busy && !game.people.some((p) => p.empire === empire)}
      onTap={act && ((empire) => void act({ type: "setInPlay", empire, on: !game.config.empires.includes(empire) }))}
    />
  );
}

/** Asks the host whether a new phone really belongs to someone already in the game. */
export function RejoinRequests({ game, busy, act }: { game: PublicGame; busy: boolean; act: HostAct }) {
  const requests = game.people.filter((p) => p.rejoining);
  if (requests.length === 0) return null;
  return <div class="rejoins">{requests.map((p) => (
    <div class="notice row" role="alert" key={p.id}>
      <p>
        <strong>{p.name}</strong> wants to come back on another phone.
        {p.online && " Their old phone still has the game open, so check with them first."}
      </p>
      <button class="primary" disabled={busy} onClick={() => void act({ type: "allowRejoin", person: p.id })}>Let them in</button>
      <button disabled={busy} onClick={() => void act({ type: "refuseRejoin", person: p.id })}>Refuse</button>
    </div>
  ))}</div>;
}

/** Players who called for help. The first game master to answer goes, so that two don't. */
function HelpRequests({ game, busy, act }: { game: PublicGame; busy: boolean; act: HostAct }) {
  const asking = game.people.filter((p) => p.help);
  const open = asking.filter((p) => p.help!.by === null).length;
  const before = useRef(open);
  useEffect(() => {
    if (open > before.current) ring(2);
    before.current = open;
  }, [open]);
  if (asking.length === 0) return null;
  return <div class="rejoins">{asking.map((p) => (
    <div class={`notice row ${p.help!.by === null ? "help" : ""}`} role="alert" key={p.id}>
      <p><strong>{p.name}</strong>{p.empire && ` (${empireName(p.empire)})`} {p.help!.by === null ? "needs help." : `is getting help from ${p.help!.by}.`}</p>
      {p.help!.by === null && <button class="primary" disabled={busy} onClick={() => void act({ type: "answerHelp", person: p.id, name: getHostName() })}>I'm going</button>}
      <button disabled={busy} onClick={() => void act({ type: "endHelp", person: p.id })}>Done</button>
    </div>
  ))}</div>;
}

/** Lets a game master get notifications when they're not looking at this page. */
function HostAlerts({ code }: { code: string }) {
  const [on, setOn] = useState(false);
  const { busy, error, run } = useAction();
  const enable = () => run(() => turnOnPush(code, getHostToken(code)!, "host")).then((ok) => ok && setOn(true));
  useEffect(() => {
    if (canPush && Notification.permission === "granted") void enable();
  }, [code]);
  if (!canPush || on) return null;
  return <><button disabled={busy} onClick={() => void enable()}>Notify me when someone needs help</button><Problem>{error}</Problem></>;
}

export function HostPanel({ code }: { code: string }) {
  const { game, online, missing } = useGame(code);
  const { isHost, busy, error, act } = useHost(code);
  if (!isHost)
    return <main class="page"><h1>Log in as the host</h1><a class="button" href={link("/host")}>Log in</a></main>;
  if (missing || !game) return <GameStatus missing={missing} online={online} />;
  const waiting = game.status === "playing" ? waitingFor(game, game.config) : [];
  const names = new Map(game.people.map((p) => [p.empire, p.name]));

  return (
    <main class="host">
      <header>
        <p class="code">{code}</p>
        <div>
          <h1>{game.status === "playing" ? `Turn ${game.turn}: ${phaseTitle(game).number} ${phaseTitle(game).name}` : game.status === "lobby" ? "Waiting room" : game.status === "picking" ? "Empire selection" : "Game over"}</h1>
          {game.status === "playing" && <Steps game={game} />}
          {waiting.length > 0 && waiting.length < game.players.length && (
            <p>Waiting for {waiting.map((p) => names.get(p.empire) ?? empireName(p.empire)).join(", ")}</p>
          )}
        </div>
        <div class="row">
          <a class="button" href={link(`/display/${code}`)} target={PROJECTOR_TAB}>Open projector</a>
          <HostButtons game={game} busy={busy} act={act} />
        </div>
      </header>
      {!online && <p class="offline" role="status">Connection lost. Trying again…</p>}
      <Problem>{error}</Problem>
      <HelpRequests game={game} busy={busy} act={act} />
      <RejoinRequests game={game} busy={busy} act={act} />
      <div class="host-body">
        <section class="sheet">
          {game.players.length > 0 ? (
            <div class="scroll">
              <table>
                <thead><tr><th>Empire</th><th>Population</th><th>Cities</th><th>A.S.T. space</th><th>Military</th><th>Wonder</th><th>This phase</th></tr></thead>
                <tbody>{game.players.map((p) => <EmpireRow key={p.empire} game={game} p={p} player={names.get(p.empire)} busy={busy} act={act} />)}</tbody>
              </table>
            </div>
          ) : (
            <Sets game={game} busy={busy} act={act} />
          )}
        </section>
        <People game={game} busy={busy} act={act} />
      </div>
    </main>
  );
}

function Sets({ game, busy, act }: { game: PublicGame; busy: boolean; act: HostAct }) {
  const { sets } = game.config;
  return (
    <div class="stack">
      <div class="row">
        {SETS.map((s) => {
          const next = sets.includes(s.id) ? sets.filter((x) => x !== s.id) : [...sets, s.id];
          return (
            <label class="check" key={s.id}>
              <input type="checkbox" checked={sets.includes(s.id)} disabled={busy || empiresIn(next).length === 0} onChange={() => void act({ type: "setSets", sets: next })} />
              {s.name}
            </label>
          );
        })}
      </div>
      {game.status === "picking" && <SetupNote game={game} busy={busy} act={act} />}
      {game.status === "picking" && <HostMap game={game} busy={busy} act={act} />}
    </div>
  );
}

function People({ game, busy, act }: { game: PublicGame; busy: boolean; act: HostAct }) {
  const [ending, setEnding] = useState(false);
  const open = game.status === "picking" ? game.config.empires : game.players.map((p) => p.empire);
  return (
    <aside class="sheet">
      <h2>Players ({game.people.length})</h2>
      {!__TRIAL__ && <HostAlerts code={game.code} />}
      <ul class="list">
        {game.people.map((person) => (
          <li key={person.id}>
            <span>
              {person.name}
              {!__TRIAL__ && !person.online && <small>{person.push ? "Away, gets notifications" : "Away"}</small>}
            </span>
            {game.status !== "lobby" && <select
              aria-label={`Empire for ${person.name}`}
              value={person.empire ?? ""}
              disabled={busy}
              onChange={(e) => void act({ type: "assign", person: person.id, empire: e.currentTarget.value || null })}
            >
              <option value="">No empire</option>
              {open.map((id) => (
                <option key={id} value={id} disabled={game.people.some((o) => o !== person && o.empire === id)}>{empireName(id)}</option>
              ))}
            </select>}
            <button aria-label={`Remove ${person.name}`} disabled={busy} onClick={() => void act({ type: "remove", person: person.id })}>Remove</button>
          </li>
        ))}
      </ul>
      {game.status === "playing" && (
        <div class="row end">
          {ending ? (
            <><button class="primary" disabled={busy} onClick={() => void act({ type: "finish" })}>End the game now</button><button onClick={() => setEnding(false)}>Keep playing</button></>
          ) : (
            <button class="link" onClick={() => setEnding(true)}>End the game</button>
          )}
        </div>
      )}
    </aside>
  );
}

function EmpireRow({ game, p, player, busy, act }: { game: PublicGame; p: Player; player?: string; busy: boolean; act: HostAct }) {
  const { config } = game;
  const input = PHASES[game.phase]!.input;
  const name = empireName(p.empire);
  const waiting = waitingFor(game, config).includes(p);
  const confirm = (extra: object) => void act({ type: "confirmFor", empire: p.empire, ...extra });
  const number = (field: "census" | "cities" | "ast", max: number, min = 0) => (
    <input
      type="number"
      min={min}
      max={max}
      aria-label={`${name} ${field}`}
      value={p[field] ?? ""}
      onChange={(e) => void act({ type: "edit", empire: p.empire, patch: { [field]: e.currentTarget.valueAsNumber } })}
    />
  );
  return (
    <tr>
      <th><Bar empire={p.empire} player={player} done={p.confirmed} /></th>
      <td>{number("census", MAX_TOKENS)}</td>
      <td>{number("cities", MAX_CITIES)}</td>
      <td>{number("ast", lastSpace(p.empire, config), 1)} <small>{ERAS[eraAt(p.empire, p.ast, config)]!.short}</small></td>
      <td><input type="checkbox" aria-label={`${name} holds Military`} checked={p.military} onChange={(e) => void act({ type: "edit", empire: p.empire, patch: { military: e.currentTarget.checked } })} /></td>
      <td><input type="checkbox" aria-label={`${name} owns Wonder of the World`} checked={!!p.wonder} onChange={(e) => void act({ type: "edit", empire: p.empire, patch: { wonder: e.currentTarget.checked } })} /></td>
      <td><div class="row">
        {p.confirmed || !waiting ? "" : input === "ast" ? (
            <>
              <button disabled={busy || astCities(p) < nextRequirement(p, config).cities} onClick={() => confirm({ choice: "advance" })}>Forward</button>
              <button disabled={busy} onClick={() => confirm({ choice: "stay" })}>Stay</button>
            </>
        ) : (
          <button disabled={busy} onClick={() => confirm(input === "census" ? { value: p.census ?? 0 } : input === "cities" ? { value: p.cities } : {})}>Confirm</button>
        )}
      </div></td>
    </tr>
  );
}
