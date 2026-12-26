import { useId } from "preact/hooks";
import { EMPIRES, empiresIn, getEmpire, type SetId } from "../../shared/data.ts";
import type { PublicGame } from "../../shared/game.ts";
import { asset } from "./env.ts";
import { fogOver, type Panel } from "./fog.ts";
import { REGIONS } from "./regions.ts";
import { retryImage } from "./ui.tsx";

/** The parts of the board that come with each set, as x, y, width and height on the map. */
const PANELS: Record<SetId, Panel[]> = {
  west: [[0, 658, 697, 483]],
  east: [[697, 658, 700, 483]],
  silk: [[739, 484, 658, 174], [1222, 175, 175, 309]],
  feNorth: [[1397, 0, 348, 484]],
  feSouth: [[1397, 484, 523, 482]],
};

export function mapBox(sets: SetId[]) {
  const panels = sets.flatMap((s) => PANELS[s]);
  const x = Math.min(...panels.map((p) => p[0]));
  const y = Math.min(...panels.map((p) => p[1]));
  const width = Math.max(...panels.map((p) => p[0] + p[2])) - x;
  const height = Math.max(...panels.map((p) => p[1] + p[3])) - y;
  return { panels, x, y, width, height };
}

const shorten = (name: string, max: number) => (name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name);

interface Props {
  game: PublicGame;
  /** "taken" lights up the empires people have picked, and "free" the ones still open. */
  highlight: "taken" | "free";
  /** The empire of the person looking at the map. */
  mine?: string | null;
  canTap?: (empire: string) => boolean;
  onTap?: (empire: string) => void;
}

/** The game board, with the empires in their own colors and everything that's out of play darkened. */
export function EmpireMap({ game, highlight, mine, canTap, onTap }: Props) {
  const id = useId();
  const { sets, empires } = game.config;
  const { panels, x, y, width, height } = mapBox(sets);
  const holders = new Map(game.people.flatMap((p) => (p.empire ? [[p.empire, p.name] as const] : [])));
  const available = new Set(empiresIn(sets).map((e) => e.id));

  const regions = EMPIRES.map(({ id: empire, name, color }) => {
    const holder = holders.get(empire);
    const state = !empires.includes(empire)
      ? "out"
      : empire === mine
        ? "mine"
        : (highlight === "taken") === (holder !== undefined)
          ? "lit"
          : "dim";
    return { empire, name, color, holder, state, tap: !!onTap && available.has(empire) && (canTap?.(empire) ?? true) };
  });

  return (
    <svg class="map" viewBox={`${x} ${y} ${width} ${height}`} role="group" aria-label="Map of the empires">
      <clipPath id={id}>{panels.map(([px, py, w, h]) => <rect key={`${px},${py}`} x={px} y={py} width={w} height={h} />)}</clipPath>
      <g clip-path={`url(#${id})`}>
        <image href={asset("graphics/map.webp")} width="1920" height="1141" onError={retryImage} />
        {regions.map((r) => (
          <path
            key={r.empire}
            d={REGIONS[r.empire]!.path}
            fill-rule="evenodd"
            class={`region ${r.state} ${r.tap ? "tap" : ""}`}
            style={{ "--color": getEmpire(r.empire).color }}
            data-empire={r.empire}
            onClick={r.tap ? () => onTap!(r.empire) : undefined}
          />
        ))}
        <image class="fog" href={fogOver(panels, x, y, width, height)} x={x} y={y} width={width} height={height} preserveAspectRatio="none" />
      </g>
      {regions.filter((r) => available.has(r.empire) && r.state !== "out").map((r) => {
        const { x, y, room } = REGIONS[r.empire]!;
        const size = Math.min(19, Math.max(12, room * 0.42));
        return (
          <text key={r.empire} class={`label ${r.state}`} x={x} y={y} font-size={size}>
            <tspan x={x} dy={r.holder ? "-0.1em" : "0.35em"}>{r.name}</tspan>
            {r.holder && <tspan x={x} dy="1em" class="holder">{shorten(r.holder, 14)}</tspan>}
          </text>
        );
      })}
    </svg>
  );
}
