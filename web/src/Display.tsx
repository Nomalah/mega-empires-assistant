import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "preact/hooks";
import { ERAS, getEmpire, MAX_CITIES, PHASES, trackOf } from "../../shared/data.ts";
import { empireName, endNotice, eraAt, movementOrder, waitingFor, type PublicGame } from "../../shared/game.ts";
import { blocksOf } from "../../shared/setups.ts";
import { useGame, useWakeLock } from "./api.ts";
import { asset, FRAMED, link } from "./env.ts";
import { mapBox } from "./EmpireMap.tsx";
import { HostButtons, HostMap, RejoinRequests, SetupNote, useHost, type HostAct } from "./HostPanel.tsx";
import { SmallProjector } from "./Trial.tsx";
import { Bar, BlockSymbol, GameStatus, Marker, Problem } from "./ui.tsx";

export function Display({ code }: { code: string }) {
  const { game, online, missing } = useGame(code);
  const { isHost: hasToken, busy, error, act } = useHost(code);
  const isHost = hasToken && !FRAMED;
  const small = useSmallScreen();
  useWakeLock();
  if (missing || !game) return <GameStatus missing={missing} online={online} />;
  if (__TRIAL__ && small && !FRAMED)
    return (
      <SmallProjector code={code}>
        <Problem>{error}</Problem>
        {isHost && <RejoinRequests game={game} busy={busy} act={act} />}
        {isHost && <HostButtons game={game} busy={busy} act={act} />}
      </SmallProjector>
    );
  return (
    <div class="display">
      {game.status === "lobby" || game.status === "picking" ? <Lobby game={game} host={isHost ? { busy, act } : undefined} /> : <Board game={game} />}
      {(isHost || !online) && (
        <footer>
          {!online && <span class="offline" role="status">Connection lost. Trying again…</span>}
          <Problem>{error}</Problem>
          {isHost && <RejoinRequests game={game} busy={busy} act={act} />}
          {isHost && (
            <>
              <a class="button" href={link(`/host/${code}`)}>Manage players</a>
              <button onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>Full screen</button>
              <HostButtons game={game} busy={busy} act={act} />
            </>
          )}
        </footer>
      )}
    </div>
  );
}

function useSmallScreen() {
  const query = "(max-width: 900px), (max-height: 500px)";
  const [small, setSmall] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const follow = () => setSmall(list.matches);
    list.addEventListener("change", follow);
    return () => list.removeEventListener("change", follow);
  }, []);
  return small;
}

function Lobby({ game, host }: { game: PublicGame; host?: { busy: boolean; act: HostAct } }) {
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
      <p class="quiet">With the server, phones join here with a code or QR.</p>
    </section>
  ) : (
    <section class="join">
      <p>Go to <strong>{location.host}</strong> and enter</p>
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
        <section>
          <h1>Waiting room</h1>
          <p>{game.people.length === 0 ? "Nobody has joined yet." : `${game.people.length} here. You'll pick empires once everyone has joined.`}</p>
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
        <section>
          <h1>Pick your empire</h1>
          {host && <SetupNote game={game} {...host} />}
          <p><strong>{choosing.length === 0 ? "Everyone has picked" : `Still choosing (${choosing.length})`}</strong></p>
          <ul class="names">{choosing.map((p) => <li key={p.id}>{p.name}</li>)}</ul>
        </section>
      </div>
      <HostMap game={game} busy={host?.busy ?? false} act={host?.act} />
    </div>
  );
}

function Board({ game }: { game: PublicGame }) {
  const { config, players } = game;
  const waiting = waitingFor(game, config);
  const { starts, last } = trackOf("", config.expert);
  const spaces = Array.from({ length: last }, (_, i) => i + 1);
  const order = movementOrder(players);
  const topCities = Math.max(5, ...players.map((p) => p.cities));
  const cityRows = Array.from({ length: Math.min(topCities, MAX_CITIES) + 1 }, (_, i) => i).reverse();
  const phase = PHASES[game.phase]!;
  const notice = endNotice(game, config);
  // Large games count cities, and deal trade cards, separately for each block.
  const blockOf = blocksOf(players.map((p) => p.empire));
  const blocks = (["West", "East", "Far East"] as const).filter((b) => [...blockOf.values()].includes(b));
  // Markers shrink when many empires have the same number of cities, so the list always fits.
  const perRow = blocks.length === 3 ? 2 : blocks.length === 2 ? 3 : 6;
  const markerRows = cityRows.reduce((sum, n) => {
    const same = players.filter((p) => p.cities === n);
    const most = Math.max(...(blocks.length > 0 ? blocks : [undefined]).map((b) => same.filter((p) => blockOf.get(p.empire) === b).length));
    return sum + Math.max(1, Math.ceil(most / perRow));
  }, 0);

  return (
    <div class={`board ${players.length > 14 ? "crowded" : ""}`} style={{ "--rows": players.length, "--marker-rows": markerRows, "--per-row": perRow }}>
      <header>
        <div class="turn">Turn <b>{game.turn}</b></div>
        <div class="now">
          <h1>{game.status === "finished" ? "Game over" : phase.name}</h1>
          <p>
            {game.status === "finished" ? "Count your victory points."
              : !config.confirm[game.phase] ? phase.todo
              : waiting.length === 0 ? "Everyone has confirmed."
              : waiting.length <= 6 ? `Waiting for ${waiting.map((p) => empireName(p.empire)).join(", ")}`
              : `${players.length - waiting.length} of ${players.length} have confirmed`}
          </p>
        </div>
        <ol class="phases" aria-label="Phases">
          {PHASES.map((p, i) => <li key={p.name} class={i === game.phase ? "current" : i < game.phase ? "past" : ""} aria-current={i === game.phase ? "step" : undefined}>{i + 1}</li>)}
        </ol>
        <Clock since={game.phaseStartedAt} />
      </header>
      {notice && <p class="final">{notice}</p>}

      <section class="ast">
        <h2>A.S.T.</h2>
        <div class="grid" style={{ "--spaces": last }}>
          <div class="grid-row eras">
            <span />
            {ERAS.map((era, i) => {
              const from = starts[i]!;
              const to = starts[i + 1] ?? last + 1;
              return <span key={era.name} class={`era era-${i}`} style={{ gridColumn: `span ${to - from}` }} title={era.name}>{era.short}</span>;
            })}
          </div>
          {players.map((p) => (
            <div class="grid-row" key={p.empire}>
              <span class={`name ${waiting.includes(p) ? "late" : ""}`}>
                <Bar empire={p.empire} />
                <i>{p.confirmed ? "✓" : ""}</i>
              </span>
              {spaces.map((s) => (
                <span key={s} class={`cell era-${eraAt(p.empire, s, config)}`}>
                  {s === p.ast && <Marker empire={p.empire} />}
                </span>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section class="census">
        <h2>Census <small>movement order</small></h2>
        <ol>
          {order.map((p) => (
            <li key={p.empire}>
              <Bar empire={p.empire} />
              {p.military && <small>Military</small>}
              <b>{p.census ?? "–"}</b>
            </li>
          ))}
        </ol>
      </section>

      <section class="cities">
        <h2>Cities</h2>
        <dl class={blocks.length > 0 ? "blocks" : ""}>
          {blocks.length > 0 && <div class="block-names"><dt />{blocks.map((b) => <dd key={b}><BlockSymbol block={b} />{b}</dd>)}</div>}
          {cityRows.map((n) => (
            <div key={n}>
              <dt>{n}</dt>
              {(blocks.length > 0 ? blocks : [undefined]).map((block) => (
                <dd key={block ?? "all"}>
                  {players.filter((p) => p.cities === n && blockOf.get(p.empire) === block).map((p) => (
                    <Marker key={p.empire} empire={p.empire} />
                  ))}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  const minutes = Math.floor(seconds / 60);
  return <time class="clock" title="Time in this phase">{minutes}:{String(seconds % 60).padStart(2, "0")}</time>;
}
