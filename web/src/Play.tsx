import { useEffect, useRef, useState } from "preact/hooks";
import { ERAS, getEmpire, MAX_CITIES, MAX_TOKENS, PHASES } from "../../shared/data.ts";
import {
  astCities, cardLines, empireName, endNotice, turnEvent, eraAt, isAutomatic, isBuying, movementOrder, MOVEMENT_PHASE, needsConfirm, nextRequirement, phaseTitle, taxOutlook, todo,
  ABILITIES_PHASE, ADVANCES_PHASE, progressOrder, SELECTION_PHASE, RESOLUTION_PHASE, TAX_PHASE, TRADE_CARDS_PHASE, waitingFor, type AstChoice, type Player, type PublicGame,
} from "../../shared/game.ts";
import { currentCalamity, currentRevolt, familyOf, isEventStep } from "../../shared/resolution.ts";
import { blocksOf } from "../../shared/setups.ts";
import { ApiError, call, getSeat, setSeat, useAction, useGame, useWakeLock, type Seat } from "./api.ts";
import { asset } from "./env.ts";
import { canPush, isInstalled, isIos, turnOnPush } from "./push.ts";
import { EmpireMap, mapBox } from "./EmpireMap.tsx";
import { EventTurn, KeptCalamities, namer, plural, SelectCalamities } from "./Events.tsx";
import { PlayerRecap } from "./Recap.tsx";
import { RulesButton } from "./Rules.tsx";
import { BreakTimer, TradeTimer } from "./Timer.tsx";
import { BlockSymbol, GameStatus, Marker, Problem, retryImage, Stepper, Steps } from "./ui.tsx";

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
    <main class="page play mat" style={me.empire ? { "--color": getEmpire(me.empire).color } : undefined}>
      {!online && <p class="offline" role="status">Connection lost. Trying again…</p>}
      <header class="who">
        {me.empire && <Marker empire={me.empire} />}
        <div>
          <strong>{me.empire ? empireName(me.empire) : me.name}</strong>
          <small>{me.empire ? me.name : `Game ${code}`}</small>
        </div>
        {!me.help && <button disabled={busy} onClick={() => void act({ type: "help", on: true })}>Get help</button>}
      </header>
      {me.help && (
        <div class="notice row">
          <p><strong>{me.help.by === null ? "The game masters know you need help." : `${me.help.by} is coming to help you.`}</strong></p>
          <button disabled={busy} onClick={() => void act({ type: "help", on: false })}>Cancel</button>
        </div>
      )}
      {me.empire && <img class="portrait" src={asset(`graphics/empires/${me.empire}.webp`)} alt="" onError={retryImage} />}
      {game.status === "finished" ? (
        <PlayerRecap game={game} empire={player?.empire} />
      ) : game.break ? (
        <section class="sheet"><h1>Break</h1><BreakTimer game={game} onEnd={() => navigator.vibrate?.([400, 200, 400])} /></section>
      ) : game.status === "playing" && player ? (
        <Turn key={`${game.turn}-${game.phase}-${game.step}`} game={game} player={player} busy={busy} act={act} />
      ) : (
        <WaitingRoom game={game} me={seat.id} busy={busy} act={act} />
      )}
      <Problem>{error}</Problem>
      {game.status !== "finished" && !__TRIAL__ && <Alerts code={code} token={seat.token} brief={game.status === "playing"} />}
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
        <p>Keep this page open until they do.</p>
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
        <h1>Waiting room</h1>
        <p>{game.people.length} here. You pick an empire once everyone has joined.</p>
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
            ? "You can still switch until the host starts the game."
            : "Tap one on the map or in the list."}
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
  const notice = endNotice(game, config) ?? turnEvent(game);
  const block = blocksOf(game.players.map((p) => p.empire)).get(player.empire);
  const buying = isBuying(game);
  const title = phaseTitle(game);
  const nameOfEmpire = namer(game);
  const nameOf = (p: Player) => nameOfEmpire(p.empire);
  const family = familyOf(game, player.empire);
  const far = family === "far";
  const events = isEventStep(game);
  const byProgress = game.phase === ABILITIES_PHASE || game.phase === ADVANCES_PHASE;
  const line = cardLines(game).find((l) => l.includes(player)) ?? [];
  const inLine = line.indexOf(player);
  const myRevolt = game.revolts?.find((r) => r.empire === player.empire);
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
      <section class="sheet">
      <p class="tab">Turn {game.turn} · Phase {title.number}</p>
      <RulesButton game={game} families={[family]} />
      <h1>{currentCalamity(game)?.name ?? title.name}</h1>
      {game.step !== "major" && <Steps game={game} />}
      {game.phase === TRADE_CARDS_PHASE && <p class="hold">Don't trade yet. Trading starts in the next phase.</p>}
      {game.tradeEndsAt !== undefined && <TradeTimer game={game} onEnd={() => navigator.vibrate?.([400, 200, 400, 200, 400])} />}
      {game.phase !== TAX_PHASE && game.step !== "deal" && !events && phase.input !== "ast" && (phase.input !== "calamities" || player.confirmed) && <p class="todo">{todo(game)}</p>}
      {game.phase === MOVEMENT_PHASE && <p class="big">You move <b>{place}</b> of {order.length}</p>}
      {byProgress && <p>You're number <strong>{progressOrder(game.players).indexOf(player) + 1}</strong> of {order.length} in A.S.T. order, if the order matters.</p>}
      {game.phase === TAX_PHASE && !events && player.cities > 0 && <Tax player={player} far={far} busy={busy} confirm={confirm} />}
      {game.step === "deal" && (
        player.cities === 0 ? <p>You have no cities, so you get no trade cards.</p>
          : <p class="big"><b>{player.cities}</b> trade {player.cities === 1 ? "card" : "cards"}{block && <> from the <BlockSymbol block={block} /> {block} block</>}</p>
      )}
      {buying && block && <p>Buy from the <BlockSymbol block={block} /> {block} block.</p>}
      {inLine >= 0 && !player.confirmed && game.phase === TRADE_CARDS_PHASE && (
        <p class="line">
          {inLine === 0 ? <strong>You're first in line.</strong> : <><strong>{nameOf(line[inLine - 1]!)}</strong> is just before you.</>}
          {" "}<small>You're {inLine + 1} of {line.length}{block && ` in the ${block} block`}.</small>
        </p>
      )}

      {events ? (
        <EventTurn
          key={currentCalamity(game)?.id ?? currentRevolt(game)?.empire}
          game={game} player={player} busy={busy} nameOf={nameOfEmpire} confirm={confirm}
          setCities={(value) => void act({ type: "cities", value })}
        />
      ) : game.step === "deal" ? (
        player.cities > 0 && <p class="waiting">{player.confirmed ? "You have your cards. " : ""}{waiting.length > 0 ? `Dealing now: ${waiting.map(nameOf).join(", ")}.` : "Everyone has their cards."}</p>
      ) : !needsConfirm(game, config) ? (
        game.tradeEndsAt === undefined && <p class="waiting">The host moves this phase on.</p>
      ) : player.confirmed ? (
        <div class="done">
          {phase.input === "ast" && (
            <p><strong>
              {player.choice === "advance" ? "Your marker moves forward one space."
                : player.choice === "back" ? "You have no cities, so your marker moves back one space."
                : astCities(player) < need.cities ? `You stay where you are. The next space needs ${need.cities} cities, and you have ${astCities(player)}.`
                : "You stay where you are."}
            </strong></p>
          )}
          {game.phase === TAX_PHASE && player.cities === 0 && <p><strong>You have no cities, so you have no tax to collect.</strong> There's nothing for you to do.</p>}
          {game.phase === TAX_PHASE && myRevolt && <p><strong>Tax revolt: {plural(myRevolt.cities, "city", "cities")}.</strong> The app finds out who takes over once everyone has paid.</p>}
          {game.phase === SELECTION_PHASE && <KeptCalamities game={game} player={player} />}
          <p>{phase.input !== "ast" && !isAutomatic(game, config, player) && <strong>You're done. </strong>}{waiting.length > 0 && `Waiting for ${others}.`}</p>
          {!isAutomatic(game, config, player) && !game.discards?.length && <button disabled={busy} onClick={() => void act({ type: "unconfirm" })}>Change my answer</button>}
        </div>
      ) : !myTurn ? (
        <p class="waiting">{nameOf(waiting.find((p) => line.includes(p)) ?? waiting[0]!)} is {buying ? "buying" : "moving"}. You'll be told when it's your turn.</p>
      ) : game.phase === SELECTION_PHASE ? (
        <SelectCalamities game={game} player={player} busy={busy} nameOf={nameOfEmpire} confirm={confirm} />
      ) : game.phase === TAX_PHASE ? null : phase.input === "ast" ? (
        <div class="stack">
          <p>You have enough cities to enter the {need.era.name}. Do you also have <strong>{need.also}</strong>?</p>
          <button class="primary" disabled={busy} onClick={() => choose("advance")}>Yes, move me forward</button>
          <button disabled={busy} onClick={() => choose("stay")}>No, I stay where I am</button>
        </div>
      ) : (
        <form class="stack" onSubmit={(e) => { e.preventDefault(); confirm(phase.input ? { value } : {}); }}>
          {phase.input === "census" && <Stepper label="Population on the board" value={value} max={MAX_TOKENS} onChange={setValue} />}
          {phase.input === "cities" && <Stepper label="Cities on the board" value={value} max={MAX_CITIES} onChange={setValue} />}
          <button class="primary" disabled={busy}>
            {phase.input === "census" ? `Confirm ${value} population` : phase.input === "cities" ? `Confirm ${value} ${value === 1 ? "city" : "cities"}` : buying ? "I'm done buying, or I pass" : "I'm finished"}
          </button>
        </form>
      )}

      </section>

      <dl class="facts">
        <div><dt>Population</dt><dd>{player.census ?? "–"}</dd></div>
        <div><dt>Cities</dt><dd>{player.cities}</dd></div>
        <div class="era"><dt>A.S.T.</dt><dd>{ERAS[eraAt(player.empire, player.ast, config)]!.short}</dd></div>
      </dl>
      {game.phase !== RESOLUTION_PHASE && <div class="owned">
        <label class="check">
          <input type="checkbox" checked={player.military} disabled={busy} onChange={(e) => void act({ type: "military", on: e.currentTarget.checked })} />
          <span>{far ? "Military Strategy" : "Military"}<small>I move last</small></span>
        </label>
        <label class="check">
          <input type="checkbox" checked={!!player.wonder} disabled={busy} onChange={(e) => void act({ type: "wonder", on: e.currentTarget.checked })} />
          <span>{far ? "The Pinnacle Temple" : "Wonder of the World"}<small>One more city on the A.S.T.</small></span>
        </label>
      </div>}
    </>
  );
}

/** The tax to pay, with a warning about a tax revolt. The app doesn't know the stock, so the player can enter it. */
function Tax({ player, far, busy, confirm }: { player: Player; far: boolean; busy: boolean; confirm: (answer?: object) => void }) {
  const [lost, setLost] = useState<number | null>(null);
  const [stock, setStock] = useState<number | null>(null);
  const { due, risk, revolting } = taxOutlook(player, stock);
  const cities = (n: number) => plural(n, "city", "cities");
  if (player.confirmed) return null;
  if (lost !== null)
    return (
      <form class="stack" onSubmit={(e) => { e.preventDefault(); confirm({ revolt: lost }); }}>
        <p class="todo">Move all your stock to treasury. How many of your cities couldn't you fully pay for?</p>
        <Stepper label="Revolting cities" value={lost} max={player.cities} onChange={(n) => setLost(Math.max(1, n))} />
        <button class="primary" disabled={busy}>{cities(lost)} {lost === 1 ? "revolts" : "revolt"}</button>
        <button type="button" onClick={() => setLost(null)}>I can pay after all</button>
      </form>
    );
  const revolt = <button class={risk === "certain" ? "primary" : ""} disabled={busy} onClick={() => setLost(revolting || 1)}>I have a tax revolt</button>;
  return (
    <>
      <p class="todo">Move <b>{due}</b> tokens from stock to treasury, 2 for each city.</p>
      <label class="stock">
        Tokens in your stock
        <input type="number" inputMode="numeric" min={0} max={MAX_TOKENS} placeholder="–" onInput={(e) => setStock(e.currentTarget.value === "" ? null : Math.max(0, e.currentTarget.valueAsNumber))} />
      </label>
      {risk === "certain" ? (
        <div class="hold" role="alert">
          <p class="big">Tax revolt</p>
          <p>You can't pay in full, so {revolting === player.cities ? (revolting === 1 ? "your city revolts" : "all your cities revolt") : `${cities(revolting!)} of ${player.cities} ${revolting === 1 ? "revolts" : "revolt"}`}.</p>
          <p>{far ? "Advanced Tax System prevents the revolt. With School of Principle, you don't pay for 2 cities." : "Democracy prevents the revolt. Coinage can lower your tax by 1 token per city."}</p>
        </div>
      ) : risk === "none" ? (
        <p>You can pay this, so there's no tax revolt.</p>
      ) : risk === "likely" ? (
        <p class="caution"><strong>A tax revolt looks likely.</strong> With {player.census} tokens on the board at your last count, you had at most {MAX_TOKENS - player.census!} in stock. Enter your stock to be sure.</p>
      ) : (
        <p class="caution">With fewer than {due} tokens in stock you face a tax revolt: every city you can't fully pay for revolts.</p>
      )}
      {risk === "certain" && revolt}
      <button class={risk === "certain" ? "" : "primary"} disabled={busy} onClick={() => confirm()}>{risk === "certain" ? "No revolt, I'm finished" : "I paid my tax"}</button>
      {risk !== "certain" && risk !== "none" && revolt}
    </>
  );
}

function Alerts({ code, token, brief }: { code: string; token: string; brief: boolean }) {
  const [on, setOn] = useState(false);
  const { busy, error, run } = useAction();
  const enable = () => run(() => turnOnPush(code, token)).then((ok) => ok && setOn(true));
  useEffect(() => {
    if (canPush && Notification.permission === "granted") void enable();
  }, [code, token]);
  if (!canPush) return brief ? null : <p class="quiet">This browser can't show notifications, so keep this page open.</p>;
  if (on) return null;
  return (
    <div class="alerts">
      {!brief && <p>Get a notification when the game needs you.</p>}
      <button disabled={busy} onClick={() => void enable()}>Turn on notifications</button>
      <Problem>{error}</Problem>
    </div>
  );
}
