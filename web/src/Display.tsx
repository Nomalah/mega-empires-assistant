import qrcode from "qrcode-generator";
import { Fragment } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { ERAS, getEmpire, MAX_CITIES, PHASES, trackOf } from "../../shared/data.ts";
import { empireName, endNotice, eraAt, isBuying, isSkipped, movementOrder, needsConfirm, todo, TRADE_CARDS_PHASE, waitingFor, type Player, type PublicGame } from "../../shared/game.ts";
import { blocksOf, type Block } from "../../shared/setups.ts";
import { useGame, useWakeLock } from "./api.ts";
import { asset, FRAMED, link } from "./env.ts";
import { EmpireMap, mapBox } from "./EmpireMap.tsx";
import { minutesAndSeconds, ring, TradeTimer, useNow } from "./Timer.tsx";
import { SmallProjector } from "./Trial.tsx";
import { Bar, BlockSymbol, GameStatus, Marker, Steps } from "./ui.tsx";

export function Display({ code }: { code: string }) {
  const { game, online, missing } = useGame(code);
  const small = useMedia("(max-width: 900px), (max-height: 500px)");
  useWakeLock();
  useEffect(() => {
    const press = (e: KeyboardEvent) => e.key === "f" && !e.metaKey && !e.ctrlKey && toggleFullScreen();
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  if (missing || !game) return <GameStatus missing={missing} online={online} />;
  if (__TRIAL__ && small && !FRAMED) return <SmallProjector code={code} />;
  return (
    <div class="display">
      <div class="screen">
        {game.status === "lobby" || game.status === "picking" ? <Lobby game={game} /> : <Board game={game} />}
      </div>
      {!online && <p class="offline" role="status">Connection lost. Trying again…</p>}
      {!FRAMED && <footer><button onClick={toggleFullScreen}>Full screen (F)</button></footer>}
    </div>
  );
}

const toggleFullScreen = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const follow = () => setMatches(list.matches);
    list.addEventListener("change", follow);
    return () => list.removeEventListener("change", follow);
  }, []);
  return matches;
}

function Lobby({ game }: { game: PublicGame }) {
  const address = `${location.origin}/play/${game.code}`;
  const qr = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(address);
    q.make();
    return q.createDataURL(8, 16);
  }, [address]);
  const code = __TRIAL__ ? (
    <section class="join">
      <p>Trial game</p>
      <p class="code">{game.code}</p>
    </section>
  ) : (
    <section class="join">
      <p><strong>{location.host}</strong></p>
      <p class="code">{game.code}</p>
      <img src={qr} alt={`QR code for ${address}`} />
    </section>
  );
  if (game.status === "lobby")
    return (
      <div class="lobby">
        <div class="cover">
          <img class="logo" src={asset("graphics/logo.webp")} alt="Mega Empires" />
          {code}
        </div>
        <section class="sheet">
          <h1>Waiting room</h1>
          <p class="quiet">{game.people.length} here</p>
          <ul class="joined">{game.people.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
        </section>
      </div>
    );

  const choosing = game.people.filter((p) => !p.empire);
  const { width, height } = mapBox(game.config.sets);
  const layout = width / height > 2 ? "above" : width > 1500 ? "corner" : "beside";
  return (
    <div class={`picking ${layout}`}>
      <div class="picking-side">
        {code}
        <section class="sheet">
          <h1>Pick your empire</h1>
          <p>{choosing.length === 0 ? "Everyone has picked." : "Still choosing:"}</p>
          <ul class="names">{choosing.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
        </section>
      </div>
      <EmpireMap game={game} highlight="taken" />
    </div>
  );
}

/** Laid out like the boards of the game: A.S.T. on the left, City Count over Census, and the Sequence of Play on the right. */
function Board({ game }: { game: PublicGame }) {
  const { config, players } = game;
  const waiting = waitingFor(game, config);
  const names = new Map(game.people.map((p) => [p.empire, p.name]));
  const nameOf = (p: Player) => names.get(p.empire) ?? empireName(p.empire);
  const buying = isBuying(game);
  const notice = endNotice(game, config);
  return (
    <div class="board" style={{ "--players": players.length }}>
      <Succession game={game} names={names} />
      <CityCount game={game} names={names} />
      <Census game={game} names={names} />
      <section class="sequence">
        <div class="now">
          <p class="turn">Turn {game.turn}{game.status === "playing" && game.tradeEndsAt === undefined && <Clock since={game.phaseStartedAt} />}</p>
          {game.status === "playing" && game.tradeEndsAt !== undefined && <TradeTimer game={game} onEnd={FRAMED ? undefined : () => ring()} />}
          {game.tradeEndsAt === undefined && <p>
            {game.status === "finished" ? "The game is over. Count your victory points."
              : buying && waiting.length > 0 ? `Buying now: ${waiting.map(nameOf).join(", ")}`
              : !needsConfirm(game, config) || waiting.length === 0 || waiting.length === players.length ? todo(game)
              : `Waiting for ${waiting.length <= 5 ? waiting.map(nameOf).join(", ") : `${waiting.length} players`}`}
          </p>}
          {game.status === "playing" && game.phase === TRADE_CARDS_PHASE && <p class="final">Don't trade yet</p>}
          {notice && <p class="final">{notice}</p>}
        </div>
        <h2>Sequence of Play</h2>
        <ol style={{ gridTemplateRows: PHASES.map((p, i) => `minmax(0, ${i === game.phase ? 1.7 + 0.72 * (p.steps?.length ?? 0) : 1}fr)`).join(" ") }}>
          {PHASES.map((p, i) => (
            <li key={p.name} style={{ gridRow: i + 1 }} aria-current={i === game.phase ? "step" : undefined}>
              <b>{i + 1}</b>
              <div>{p.name}{i === game.phase && <Steps game={game} />}</div>
            </li>
          ))}
          {PHASES.some((_, i) => isSkipped(game, config, i)) && <li class="inactive">Not yet active</li>}
        </ol>
      </section>
    </div>
  );
}

interface PanelProps {
  game: PublicGame;
  names: Map<string | null, string>;
}

/** The year at each space after Start, as printed on the board. */
const HISTORY = ["7000", "6000", "5000", "4300", "3300", "2700", "2000", "1800", "1700", "1500", "1400", "1300", "1200", "800", "0", "400 AD"];

/** Where each age's note starts and how wide it is, in spaces after Start. Notes alternate between two heights. */
const NOTES = [[0.9, 4.2], [4.4, 4.1], [7.4, 4.2], [8.7, 3.9], [12.3, 3.6], [12.8, 3.1]] as const;

function Succession({ game, names }: PanelProps) {
  const { config, players } = game;
  const { starts, last } = trackOf("", config.expert);
  const spaces = Array.from({ length: last }, (_, i) => i + 1);
  // The track shows the current turn even when the game outlasts it.
  const firstTurn = Math.max(1, game.turn - last + 1);
  return (
    <section class="ast" style={{ "--spaces": last }}>
      <h2>Archaeological Succession Timeline</h2>
      <div class="track history"><span>History: 8000 BC</span>{spaces.map((s) => <b key={s}>{s === 1 ? "➝" : HISTORY[s - 2]}</b>)}</div>
      <div class="ages">
        <figure><img src={asset("graphics/textures/scene.webp")} alt="" /><figcaption>{config.expert ? "Expert" : "Basic"} version</figcaption></figure>
        {ERAS.map((era, i) => {
          const need = config.expert ? era.expert : era.basic;
          const from = Math.max(2, starts[i]!);
          const to = starts[i + 1] ?? last + 1;
          return (
            <div key={era.name} class={`age age-${i}`} style={{ "--left": NOTES[i]![0], "--width": NOTES[i]![1], "--middle": (from + to) / 2 - 1 }}>
              <h3>{era.name}</h3>
              <p>{need.cities === 0 ? "No requirements" : `${need.cities} cities`}{need.also && <small>{need.also.replace("{cheap} ", "")}</small>}</p>
            </div>
          );
        })}
      </div>
      {players.map((p) => (
        <div class="track" key={p.empire}>
          <Bar empire={p.empire} player={names.get(p.empire)} done={p.confirmed} />
          {spaces.map((s) => (
            <span
              key={s}
              class={`space ${eraAt(p.empire, s, config) % 2 === 0 && s > 1 ? "shaded" : ""} ${s === 1 ? "start" : ""}`}
              style={s === last ? { background: getEmpire(p.empire).color } : undefined}
            >
              {s === p.ast && <Marker empire={p.empire} done={p.confirmed} />}
            </span>
          ))}
        </div>
      ))}
      <div class="track points"><span>Victory points</span>{spaces.map((s) => <b key={s}>{s > 1 && (s - 1) * 5}</b>)}</div>
      <div class="track turns">
        <span>Turn</span>
        {spaces.map((s) => {
          const turn = firstTurn + s - 1;
          return <b key={s} aria-current={turn === game.turn ? "step" : undefined}>{turn}</b>;
        })}
      </div>
    </section>
  );
}

/** Width of a City Count column compared to the height of all its rows, on a 16:9 screen. */
const COLUMN_SHAPE = 0.18;

function CityCount({ game, names }: PanelProps) {
  const { players } = game;
  const columns = Array.from({ length: MAX_CITIES + 1 }, (_, i) => i);
  // Large games deal trade cards separately for each block, so each block gets its own row.
  const blockOf = blocksOf(players.map((p) => p.empire));
  const blocks = (["West", "East", "Far East"] as const).filter((b) => [...blockOf.values()].includes(b));
  const rows = blocks.length > 0 ? blocks : [undefined];
  const inCell = (cities: number, block?: Block) => players.filter((p) => p.cities === cities && blockOf.get(p.empire) === block);
  // All tiles have the size that still fits the fullest cell.
  const most = Math.max(...columns.flatMap((n) => rows.map((b) => inCell(n, b).length)));
  const size = (across: number) => Math.min(COLUMN_SHAPE / across, 1 / rows.length / Math.ceil(most / across));
  const across = [1, 2, 3, 4].reduce((best, n) => (size(n) > size(best) ? n : best));
  return (
    <section class={`cities ${across > 1 ? "small" : ""}`} style={{ "--across": across, "--down": Math.ceil(most / across), "--rows": rows.length }}>
      <h2 class="arrows">City Count</h2>
      <div class="count">
        <span />{columns.map((n) => <b key={n}>{n}</b>)}
        {rows.map((block) => (
          <Fragment key={block ?? "all"}>
            <span>{block && <BlockSymbol block={block} />}</span>
            {columns.map((n) => (
              <div key={n}>
                {inCell(n, block).map((p) => <Marker key={p.empire} empire={p.empire} player={across === 1 && most * rows.length <= 7 ? names.get(p.empire) : undefined} done={p.confirmed} />)}
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </section>
  );
}

function Census({ game, names }: PanelProps) {
  const order = movementOrder(game.players);
  const across = order.length > 20 ? 3 : 2;
  return (
    <section class="census" style={{ "--across": across, "--down": Math.ceil(order.length / across) }}>
      <h2>Census</h2>
      <ol>
        {order.map((p) => (
          <li key={p.empire}>
            <b>{p.census ?? "–"}</b>
            <Bar empire={p.empire} player={names.get(p.empire)} done={p.confirmed} />
            {p.military && <small title="Military: moves last">Mil.</small>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Clock({ since }: { since: number }) {
  const seconds = Math.max(0, Math.floor((useNow() - since) / 1000));
  return <time class="clock" title="Time in this phase">{minutesAndSeconds(seconds)}</time>;
}
