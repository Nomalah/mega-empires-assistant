import { useRef, useState } from "preact/hooks";
import { empireName, type PublicGame } from "../../shared/game.ts";
import { awards, CHARTS, citiesLost, series } from "../../shared/recap.ts";
import { listOf, plural } from "./Events.tsx";
import { Swatch } from "./ui.tsx";

const WIDTH = 600;
const LEFT = 34;
const BOTTOM = 26;
const TOP = 14;

/** One line for each player over the turns, with one of them picked out. The others stay as the background. */
function Chart({ game, name, column, height, highlight, label, peak }: { game: PublicGame; name: string; column: number; height: number; highlight: string; label: string; peak?: boolean }) {
  const [at, setAt] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const lines = game.players.map((p) => ({ empire: p.empire, values: series(game, p.empire, column) }));
  const turns = Math.max(1, ...lines.map((l) => l.values.length));
  const highest = Math.max(1, ...lines.flatMap((l) => l.values));
  const step = [1, 2, 3, 5, 10, 15, 20].find((s) => highest / s <= 4) ?? 20;
  const top = Math.ceil(highest / step) * step;
  const right = 16;
  const x = (turn: number) => LEFT + (turns === 1 ? 0.5 : turn / (turns - 1)) * (WIDTH - LEFT - right);
  const y = (value: number) => height - BOTTOM - (value / top) * (height - BOTTOM - TOP);
  const path = (values: number[]) => values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const own = lines.find((l) => l.empire === highlight)!.values;
  const shown = at ?? own.length - 1;
  const every = Math.ceil(turns / 8);
  const move = (e: PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    const turn = Math.round((((e.clientX - box.left) / box.width) * WIDTH - LEFT) / (WIDTH - LEFT - right) * (turns - 1));
    setAt(Math.min(own.length - 1, Math.max(0, turn)));
  };
  if (own.length === 0) return null;
  return (
    <figure class="chart">
      <figcaption><strong>{name}</strong><span>{label}: <b>{peak && at === null ? `${Math.max(...own)} at most` : own[shown]}</b>{at !== null && ` in turn ${at + 1}`}</span></figcaption>
      <svg ref={svg} viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={`${name} by turn. ${label} ended with ${own.at(-1)}.`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}><line class="grid" x1={LEFT} x2={WIDTH - right} y1={y(v)} y2={y(v)} /><text x={LEFT - 8} y={y(v) + 6} text-anchor="end">{v}</text></g>
        ))}
        {Array.from({ length: turns }, (_, i) => i).filter((i) => i % every === 0).map((i) => <text key={i} x={x(i)} y={height - 5} text-anchor="middle">{i + 1}</text>)}
        {lines.map((l) => l.empire !== highlight && <path key={l.empire} class="other" d={path(l.values)} />)}
        <path class="own" d={path(own)} />
        {at !== null && <line class="cross" x1={x(at)} x2={x(at)} y1={TOP} y2={height - BOTTOM} />}
        <circle class="dot" cx={x(shown)} cy={y(own[shown]!)} r="6" />
      </svg>
    </figure>
  );
}

const hasRecord = (game: PublicGame) => game.players.some((p) => series(game, p.empire, 0).length > 1);

/** Shown on the projector when the game is over. */
export function Recap({ game }: { game: PublicGame }) {
  const names = new Map(game.people.map((p) => [p.empire, p.name]));
  const nameOf = (empire: string) => names.get(empire) ?? empireName(empire);
  const best = (column: number) =>
    game.players.map((p) => ({ empire: p.empire, values: series(game, p.empire, column) })).reduce((a, b) => (Math.max(0, ...b.values) > Math.max(0, ...a.values) ? b : a)).empire;
  const list = awards(game);
  return (
    <div class="recap">
      <header><h1>The game is over</h1><p>{plural(game.turn, "turn", "turns")}, {plural(game.players.length, "player", "players")}. Count your victory points: 1 for each city, 1, 3 or 6 for each advance, 5 for each space on the A.S.T., and 5 for being the only one in your block in the last age.</p></header>
      {hasRecord(game) && <div class="charts">{CHARTS.map((c) => <Chart key={c.name} game={game} name={c.name} column={c.column} height={330} highlight={best(c.column)} label={nameOf(best(c.column))} peak={c.name !== "Spaces on the A.S.T."} />)}</div>}
      <ul class="awards" style={{ "--awards": list.length }}>
        {list.map((a) => (
          <li key={a.title}>
            <h2>{a.title}</h2>
            <div>{a.empires.slice(0, 3).map((e) => <Swatch key={e} empire={e} />)}</div>
            <strong>{a.empires.length > 3 ? `${a.empires.length} players tied` : listOf(a.empires.map(nameOf))}</strong>
            <span>{a.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The same on a player's phone, about their own empire. */
export function PlayerRecap({ game, empire }: { game: PublicGame; empire?: string }) {
  const player = game.players.find((p) => p.empire === empire);
  if (!player) return <section class="sheet"><h1>The game is over</h1></section>;
  const most = Math.max(0, ...series(game, player.empire, 1), ...series(game, player.empire, 2));
  return (
    <section class="sheet">
      <h1>The game is over</h1>
      <p>Your victory points: 1 for each city, 1, 3 or 6 for each advance, 5 for each space on the A.S.T., and 5 if only you in your block reached the last age.</p>
      {hasRecord(game) && <Chart game={game} name="Cities" column={2} height={260} highlight={player.empire} label="You" />}
      <dl class="stats">
        <div><dt>Most cities</dt><dd>{most}</dd></div>
        <div><dt>Cities lost</dt><dd>{citiesLost(game, player.empire)}</dd></div>
        <div><dt>Calamities</dt><dd>{player.struck ?? 0}</dd></div>
        <div><dt>Tax revolts</dt><dd>{player.revolts ?? 0}</dd></div>
      </dl>
    </section>
  );
}
