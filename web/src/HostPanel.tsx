import { useState } from "preact/hooks";
import { ERAS, MAX_CITIES, MAX_TOKENS, PHASES } from "../../shared/data.ts";
import { empireName, eraAt, lastSpace, mustGoBack, nextRequirement, waitingFor, type Player, type PublicGame } from "../../shared/game.ts";
import { call, getHostToken, useAction, useGame } from "./api.ts";
import { GameStatus, Problem, Swatch } from "./ui.tsx";

export type HostAct = (body: object) => Promise<boolean>;

export function useHost(code: string) {
  const token = getHostToken(code);
  const { busy, error, run } = useAction();
  const act: HostAct = (body) => run(() => call(`/games/${code}/host`, { token, ...body }));
  return { isHost: !!token, busy, error, act };
}

/** The buttons that move a game along. Shared by the projector and the host's own screen. */
export function HostButtons({ game, busy, act }: { game: PublicGame; busy: boolean; act: HostAct }) {
  const picked = game.people.filter((p) => p.empire).length;
  const waiting = waitingFor(game, game.config).length;
  const at = { turn: game.turn, phase: game.phase };
  if (game.status === "lobby")
    return <button class="primary" disabled={busy || picked === 0} onClick={() => void act({ type: "start" })}>Start with {picked} {picked === 1 ? "player" : "players"}</button>;
  return (
    <>
      {game.canGoBack && <button disabled={busy} onClick={() => void act({ type: "back" })}>Go back a phase</button>}
      {waiting > 0 && <button disabled={busy} onClick={() => void act({ type: "nudge" })}>Remind {waiting}</button>}
      {game.status === "playing" && (
        <button class={waiting ? "" : "primary"} disabled={busy} onClick={() => void act({ type: "next", ...at })}>
          {waiting ? `Go on without ${waiting}` : "Next phase"}
        </button>
      )}
    </>
  );
}

export function HostPanel({ code }: { code: string }) {
  const { game, online, missing } = useGame(code);
  const { isHost, busy, error, act } = useHost(code);
  const [name, setName] = useState("");
  const [ending, setEnding] = useState(false);
  if (!isHost)
    return <main class="page"><h1>Log in as the host</h1><a class="button" href="/host">Log in</a></main>;
  if (missing || !game) return <GameStatus missing={missing} online={online} />;
  const open = game.status === "lobby" ? game.config.empires : game.players.map((p) => p.empire);

  return (
    <main class="page wide">
      {!online && <p class="offline" role="status">Connection lost. Trying again…</p>}
      <h1>Game {code}</h1>
      <p>{game.status === "playing" ? `Turn ${game.turn}, ${PHASES[game.phase]!.name}` : game.status === "lobby" ? "Waiting room" : "Finished"}</p>
      <div class="row"><HostButtons game={game} busy={busy} act={act} /><a class="button" href={`/display/${code}`}>Projector view</a></div>
      <Problem>{error}</Problem>

      {game.players.length > 0 && (
        <section>
          <h2>Empires</h2>
          <div class="scroll">
            <table>
              <thead><tr><th>Empire</th><th>Population</th><th>Cities</th><th>A.S.T. space</th><th>Military</th><th>This phase</th></tr></thead>
              <tbody>{game.players.map((p) => <EmpireRow key={p.empire} game={game} p={p} busy={busy} act={act} />)}</tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h2>People ({game.people.length})</h2>
        <ul class="list">
          {game.people.map((person) => (
            <li key={person.id}>
              <span>{person.name}</span>
              <select
                aria-label={`Empire for ${person.name}`}
                value={person.empire ?? ""}
                disabled={busy}
                onChange={(e) => void act({ type: "assign", person: person.id, empire: e.currentTarget.value || null })}
              >
                <option value="">No empire</option>
                {open.map((id) => (
                  <option key={id} value={id} disabled={game.people.some((o) => o !== person && o.empire === id)}>{empireName(id)}</option>
                ))}
              </select>
              <button disabled={busy} onClick={() => void act({ type: "remove", person: person.id })}>Remove</button>
            </li>
          ))}
        </ul>
        <form class="row" onSubmit={(e) => { e.preventDefault(); void act({ type: "addPerson", name }).then((ok) => ok && setName("")); }}>
          <input aria-label="Name" placeholder="Someone without a phone" value={name} maxLength={24} onInput={(e) => setName(e.currentTarget.value)} />
          <button disabled={busy || !name.trim()}>Add</button>
        </form>
      </section>

      {game.status === "playing" && (
        <section class="row">
          {ending ? (
            <><button class="primary" disabled={busy} onClick={() => void act({ type: "finish" })}>Yes, end the game</button><button onClick={() => setEnding(false)}>Keep playing</button></>
          ) : (
            <button onClick={() => setEnding(true)}>End the game</button>
          )}
        </section>
      )}
    </main>
  );
}

function EmpireRow({ game, p, busy, act }: { game: PublicGame; p: Player; busy: boolean; act: HostAct }) {
  const { config } = game;
  const input = PHASES[game.phase]!.input;
  const name = empireName(p.empire);
  const waiting = waitingFor(game, config).includes(p);
  const confirm = (extra: object) => void act({ type: "confirmFor", empire: p.empire, ...extra });
  const number = (field: "census" | "cities" | "ast", max: number) => (
    <input
      type="number"
      min={0}
      max={max}
      aria-label={`${name} ${field}`}
      value={p[field] ?? ""}
      onChange={(e) => void act({ type: "edit", empire: p.empire, patch: { [field]: e.currentTarget.valueAsNumber } })}
    />
  );
  return (
    <tr>
      <th><Swatch empire={p.empire} />{name}</th>
      <td>{number("census", MAX_TOKENS)}</td>
      <td>{number("cities", MAX_CITIES)}</td>
      <td>{number("ast", lastSpace(config))} <small>{p.ast ? ERAS[eraAt(p.ast, config)]!.short : "Start"}</small></td>
      <td><input type="checkbox" aria-label={`${name} holds Military`} checked={p.military} onChange={(e) => void act({ type: "edit", empire: p.empire, patch: { military: e.currentTarget.checked } })} /></td>
      <td class="row">
        {p.confirmed ? "Done" : !waiting ? "" : input === "ast" ? (
          mustGoBack(p, config) ? <button disabled={busy} onClick={() => confirm({ choice: "back" })}>Back</button> : (
            <>
              <button disabled={busy || p.cities < nextRequirement(p, config).cities} onClick={() => confirm({ choice: "advance" })}>Forward</button>
              <button disabled={busy} onClick={() => confirm({ choice: "stay" })}>Stay</button>
            </>
          )
        ) : (
          <button disabled={busy} onClick={() => confirm(input === "census" ? { value: p.census ?? 0 } : input === "cities" ? { value: p.cities } : {})}>Confirm for them</button>
        )}
      </td>
    </tr>
  );
}
