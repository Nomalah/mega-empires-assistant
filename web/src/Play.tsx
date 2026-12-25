import { useEffect, useRef, useState } from "preact/hooks";
import { ERAS, getEmpire, MAX_CITIES, MAX_TOKENS, PHASES } from "../../shared/data.ts";
import {
  empireName, endNotice, eraAt, lastSpace, movementOrder, MOVEMENT_PHASE, mustGoBack, nextRequirement, waitingFor,
  type AstChoice, type Player, type PublicGame,
} from "../../shared/game.ts";
import { blocksOf } from "../../shared/setups.ts";
import { ApiError, call, getSeat, setSeat, useAction, useGame, useWakeLock, type Seat } from "./api.ts";
import { asset } from "./env.ts";
import { canPush, isInstalled, isIos, turnOnPush } from "./push.ts";
import { EmpireMap, mapBox } from "./EmpireMap.tsx";
import { BlockSymbol, GameStatus, Marker, Problem, retryImage, Stepper } from "./ui.tsx";

export function Play({ code }: { code: string }) {
  const [seat, setSeatState] = useState(() => getSeat(code));
  const [signedOut, setSignedOut] = useState(false);
  const { game, online, missing } = useGame(code, seat?.token, () => {
    keep(null);
    setSignedOut(true);
  });
  const { busy, error, run, clear } = useAction();
  useEffect(clear, [game?.turn, game?.phase]);

  function keep(next: Seat | null) {
    setSeat(code, next);
    setSeatState(next);
  }

  if (missing || !game) return <GameStatus missing={missing} online={online} />;
  const me = seat && game.people.find((p) => p.id === seat.id);
  if (!seat || !me) return <Join game={game} removed={signedOut || !!seat} onJoin={keep} />;

  const act = (body: object) =>
    run(async () => {
      try {
        await call(`/games/${code}/act`, { token: seat.token, ...body }, 3);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) keep(null);
        throw e;
      }
    });
  const player = game.players.find((p) => p.empire === me.empire);

  return (
    <main class="page play">
      {!online && <p class="offline" role="status">Connection lost. Trying again…</p>}
      <header class="who">
        {me.empire ? <Marker empire={me.empire} /> : <strong>{me.name}</strong>}
        <span>{me.empire && `${me.name} · `}Game {code}</span>
      </header>
      {me.empire && <img class="portrait" src={asset(`graphics/empires/${me.empire}.webp`)} alt="" onError={retryImage} />}
      {game.status === "finished" ? (
        <><h1>The game is over</h1><p>Count your victory points.</p></>
      ) : game.status === "playing" && player ? (
        <Turn key={`${game.turn}-${game.phase}`} game={game} player={player} busy={busy} act={act} />
      ) : (
        <WaitingRoom game={game} me={seat.id} busy={busy} act={act} />
      )}
      <Problem>{error}</Problem>
      {game.status !== "finished" && !__TRIAL__ && <Alerts code={code} token={seat.token} />}
      {(game.status === "lobby" || game.status === "picking") && (
        <button class="link" disabled={busy} onClick={() => void act({ type: "leave" }).then((ok) => ok && keep(null))}>Leave this game</button>
      )}
    </main>
  );
}

function Join({ game, removed, onJoin }: { game: PublicGame; removed: boolean; onJoin: (s: Seat) => void }) {
  const [name, setName] = useState("");
  const [skipInstall, setSkipInstall] = useState(false);
  const [taken, setTaken] = useState(false);
  const [pending, setPending] = useState<Seat | null>(null);
  const { busy, error, run } = useAction();

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(async () => {
      const { status } = await call<{ status: string }>(`/games/${game.code}/rejoin-status`, { token: pending.token }).catch(() => ({ status: "waiting" }));
      if (status === "allowed") onJoin(pending);
      if (status === "refused") {
        setPending(null);
        void run(() => Promise.reject(new Error("The host didn't let you in with that name. Ask them, or join with another name.")));
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [pending]);

  if (pending)
    return (
      <main class="page">
        <h1>Ask the host to let you back in</h1>
        <p>They'll see a message on the projector that {name.trim()} wants to come back. Keep this page open.</p>
        <button onClick={() => setPending(null)}>Use another name</button>
      </main>
    );

  // An iPhone keeps the installed app's data apart from Safari's, so people have to install before they join.
  if (!__TRIAL__ && isIos && !isInstalled && !skipInstall)
    return (
      <main class="page">
        <h1>Add this to your Home Screen</h1>
        <p>iPhones and iPads only send notifications for apps on the Home Screen.</p>
        <ol class="steps">
          <li>Tap the Share button in Safari.</li>
          <li>Choose <strong>Add to Home Screen</strong>.</li>
          <li>Open Mega Empires from there and enter <strong>{game.code}</strong>.</li>
        </ol>
        <button onClick={() => setSkipInstall(true)}>Join without notifications</button>
      </main>
    );

  return (
    <main class="page">
      <h1>Join game {game.code}</h1>
      {removed && <p>You're no longer in this game. Enter your name to join again.</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            try {
              onJoin(await call<Seat>(`/games/${game.code}/join`, { name }));
            } catch (e) {
              setTaken(e instanceof ApiError && e.status === 422);
              throw e;
            }
          });
        }}
      >
        <label>Your name<input value={name} maxLength={24} autoComplete="given-name" onInput={(e) => { setName(e.currentTarget.value); setTaken(false); }} /></label>
        <button class="primary" disabled={busy || !name.trim()}>Join the waiting room</button>
        <Problem>{error}</Problem>
        {taken && (
          <button type="button" disabled={busy} onClick={() => void run(async () => setPending(await call<Seat>(`/games/${game.code}/rejoin`, { name })))}>
            That's me, let me back in
          </button>
        )}
      </form>
    </main>
  );
}

type Act = (body: object) => Promise<boolean>;

function WaitingRoom({ game, me, busy, act }: { game: PublicGame; me: string; busy: boolean; act: Act }) {
  const mine = game.people.find((p) => p.id === me)?.empire;
  const started = game.status === "playing";
  if (game.status === "lobby")
    return (
      <>
        <h1>You're in the waiting room</h1>
        <p>You'll pick empires once everyone has joined. {game.people.length} {game.people.length === 1 ? "person is" : "people are"} here so far.</p>
        <ul class="names">{game.people.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
      </>
    );
  const open = started ? game.players.map((p) => p.empire) : game.config.empires;
  const pick = (id: string) => void act({ type: "pick", empire: id === mine ? null : id });
  const free = (id: string) => open.includes(id) && (id === mine || !game.people.some((p) => p.empire === id));
  return (
    <>
      <h1>{mine ? `You are ${empireName(mine)}` : "Pick your empire"}</h1>
      <p>
        {started
          ? "The game has started. Pick an empire that has nobody playing it, or ask the host to give you one."
          : mine
            ? "The game starts when the host is ready. You can still switch."
            : "Tap an empire in color on the map or in the list. First come, first served."}
      </p>
      {!started && <PanMap game={game} mine={mine} canTap={(id) => !busy && free(id)} onTap={pick} />}
      <ul class="picker">
        {open.map((id) => {
          const holder = game.people.find((p) => p.empire === id);
          return (
            <li key={id}>
              <button
                aria-pressed={id === mine}
                disabled={busy || !free(id)}
                style={free(id) ? { borderColor: getEmpire(id).color } : undefined}
                onClick={() => pick(id)}
              >
                <Marker empire={id} />
                <span class="sub"><small>{id === mine ? "Yours. Tap to give it up." : holder?.name}</small></span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** The map is too wide for a phone, so it opens zoomed in and scrolls. */
function PanMap(props: { game: PublicGame; mine?: string | null; canTap: (id: string) => boolean; onTap: (id: string) => void }) {
  const [whole, setWhole] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const { width } = mapBox(props.game.config.sets);
  useEffect(() => {
    const el = frame.current!;
    el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) * 0.8);
  }, [whole, width]);
  return (
    <div class="pan">
      <div ref={frame} style={{ "--map-width": whole ? "100%" : `max(100%, ${width * 0.85}px)` }}>
        <EmpireMap {...props} highlight="free" />
      </div>
      <button onClick={() => setWhole(!whole)}>{whole ? "Zoom in" : "Show the whole map"}</button>
    </div>
  );
}

function Turn({ game, player, busy, act }: { game: PublicGame; player: Player; busy: boolean; act: Act }) {
  const { config } = game;
  const phase = PHASES[game.phase]!;
  const [value, setValue] = useState((phase.input === "census" ? player.census : player.cities) ?? 0);
  const waiting = waitingFor(game, config);
  const myTurn = waiting.includes(player);
  const order = movementOrder(game.players);
  const place = order.indexOf(player) + 1;
  const need = nextRequirement(player, config);
  const notice = endNotice(game, config);
  const block = blocksOf(game.players.map((p) => p.empire)).get(player.empire);
  const wasMyTurn = useRef(false);
  useWakeLock();
  useEffect(() => {
    if (myTurn && !wasMyTurn.current) navigator.vibrate?.(200);
    wasMyTurn.current = myTurn;
  }, [myTurn]);

  const confirm = (extra: object = {}) => void act({ type: "confirm", turn: game.turn, phase: game.phase, ...extra });
  const choose = (choice: AstChoice) => confirm({ choice });
  const others = `${waiting.length} ${waiting.length === 1 ? "player" : "players"}`;

  return (
    <>
      {notice && <p class="notice">{notice}</p>}
      <p class="eyebrow">Turn {game.turn} · Phase {game.phase + 1} of {PHASES.length}</p>
      <h1>{phase.name}</h1>
      <p class="todo">{phase.todo}</p>
      {game.phase === MOVEMENT_PHASE && <p class="big">You move <b>{place}</b> of {order.length}</p>}
      {game.phase === 0 && player.cities > 0 && <p class="big"><b>{player.cities * 2}</b> tokens at the normal tax rate</p>}
      {phase.name === "Trade Cards" && <p class="big"><b>{player.cities}</b> trade cards{block && <> from the <BlockSymbol block={block} /> {block} block</>}</p>}

      {!config.confirm[game.phase] ? (
        <p class="waiting">The host moves this phase on.</p>
      ) : player.confirmed ? (
        <div class="done">
          <p><strong>You're done.</strong> Waiting for {others}.</p>
          <button disabled={busy} onClick={() => void act({ type: "unconfirm" })}>Change my answer</button>
        </div>
      ) : !myTurn ? (
        <p class="waiting">{empireName(waiting[0]!.empire)} is moving. You'll be told when it's your turn.</p>
      ) : phase.input === "ast" ? (
        <div class="stack">
          <p>
            To move into or within the {need.era.name} you need{" "}
            {need.cities === 0 ? "nothing" : <strong>{need.cities} cities{need.also && ` and ${need.also}`}</strong>}. You have {player.cities}{" "}
            {player.cities === 1 ? "city" : "cities"}.
          </p>
          {mustGoBack(player, config) ? (
            <button class="primary" disabled={busy} onClick={() => choose("back")}>No cities: move back one space</button>
          ) : (
            <>
              <button class="primary" disabled={busy || player.cities < need.cities || player.ast >= lastSpace(player.empire, config)} onClick={() => choose("advance")}>I meet this, move me forward</button>
              <button disabled={busy} onClick={() => choose("stay")}>I stay where I am</button>
            </>
          )}
        </div>
      ) : (
        <form class="stack" onSubmit={(e) => { e.preventDefault(); confirm(phase.input ? { value } : {}); }}>
          {phase.input === "census" && <Stepper label="Population on the board" value={value} max={MAX_TOKENS} onChange={setValue} />}
          {phase.input === "cities" && <Stepper label="Cities on the board" value={value} max={MAX_CITIES} onChange={setValue} />}
          <button class="primary" disabled={busy}>
            {phase.input === "census" ? `Confirm ${value} population` : phase.input === "cities" ? `Confirm ${value} ${value === 1 ? "city" : "cities"}` : "I'm finished"}
          </button>
        </form>
      )}

      <dl class="facts">
        <div><dt>Population</dt><dd>{player.census ?? "–"}</dd></div>
        <div><dt>Cities</dt><dd>{player.cities}</dd></div>
        <div><dt>A.S.T.</dt><dd>{ERAS[eraAt(player.empire, player.ast, config)]!.short}</dd></div>
      </dl>
      <label class="check">
        <input type="checkbox" checked={player.military} disabled={busy} onChange={(e) => void act({ type: "military", on: e.currentTarget.checked })} />
        I hold Military, so I move after everyone without it
      </label>
    </>
  );
}

function Alerts({ code, token }: { code: string; token: string }) {
  const [on, setOn] = useState(false);
  const { busy, error, run } = useAction();
  const enable = () => run(() => turnOnPush(code, token)).then((ok) => ok && setOn(true));
  useEffect(() => {
    if (canPush && Notification.permission === "granted") void enable();
  }, [code, token]);
  if (!canPush) return <p class="quiet">This browser can't show notifications, so keep this page open.</p>;
  if (on) return null;
  return (
    <div class="notice">
      <p>Get a notification when the game needs you.</p>
      <button disabled={busy} onClick={() => void enable()}>Turn on notifications</button>
      <Problem>{error}</Problem>
    </div>
  );
}
