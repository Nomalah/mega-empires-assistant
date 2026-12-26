import type { ComponentChildren } from "preact";
import { getEmpire, markerNumber } from "../../shared/data.ts";
import { currentStep, stepNumber, stepsOf, type GameState } from "../../shared/game.ts";
import type { Block } from "../../shared/setups.ts";
import { asset, link } from "./env.ts";

/** Asks for a picture again if the server was away when the page first needed it. */
export function retryImage(event: Event) {
  const image = event.currentTarget as Element;
  const name = image.hasAttribute("href") ? "href" : "src";
  const address = image.getAttribute(name);
  if (!address) return;
  image.removeAttribute(name);
  setTimeout(() => image.hasAttribute(name) || image.setAttribute(name, address), 3000);
}

export const Swatch = ({ empire }: { empire: string }) => (
  <img class="swatch" src={asset(`graphics/tokens/${empire}.webp`)} style={{ background: getEmpire(empire).color }} alt="" onError={retryImage} />
);

interface Piece {
  empire: string;
  player?: string;
  /** Darkened, because this player has finished the phase. */
  done?: boolean;
}

/**
 * The game prints even numbers in white and odd ones in black, and that stays so when a piece is
 * darkened: under black text it turns a dull grey instead of near-black, or the text would vanish.
 */
const pieceStyle = (empire: string) => {
  const { ast, color } = getEmpire(empire);
  return ast % 2 === 0 ? { "--color": color, "--ink": "#fff", "--dark": "#14100d" } : { "--color": color, "--ink": "#000", "--dark": "#7b756e" };
};

/** An empire's square marker from the game, with its number and name. */
export const Marker = ({ empire, player, done }: Piece) => (
  <span class={`marker ${done ? "finished" : ""}`} style={pieceStyle(empire)}>
    <b>{markerNumber(empire)}</b>
    <span class={getEmpire(empire).name.length > 8 ? "long" : ""}>{getEmpire(empire).name}</span>
    {player && <i>{player}</i>}
  </span>
);

/** An empire's bar from the edge of the A.S.T., with its number, name, player and picture. */
export const Bar = ({ empire, player, done }: Piece) => (
  <span class={`bar ${done ? "finished" : ""}`} style={pieceStyle(empire)}>
    <b>{markerNumber(empire)}</b>
    <span>{getEmpire(empire).name}</span>
    <i>{player}</i>
    <Swatch empire={empire} />
  </span>
);

/** The lettered steps of the current phase, with the current one marked where the app knows it. */
export function Steps({ game }: { game: GameState }) {
  const steps = stepsOf(game, game.phase);
  if (!steps) return null;
  return (
    <ul class="steps-now">
      {steps.map((name, i) => <li key={name} data-now={i === currentStep(game) ? "" : undefined}><b>{stepNumber(game.phase, i)}</b> {name}</li>)}
    </ul>
  );
}

const STAR = Array.from({ length: 16 }, (_, i) => {
  const reach = i % 2 === 1 ? 29 : i % 4 === 0 ? 50 : 43;
  const angle = (i * Math.PI) / 8;
  return `${(50 + reach * Math.sin(angle)).toFixed(1)},${(50 - reach * Math.cos(angle)).toFixed(1)}`;
}).join(" ");

/** The symbol of a trade block, as printed on its trade cards. */
export const BlockSymbol = ({ block }: { block: Block }) => (
  <svg class={`block-symbol ${block[0]}`} viewBox="0 0 100 100" aria-hidden="true">
    <polygon points={STAR} />
    <text x="50" y="65">{block[0]}</text>
  </svg>
);

export const Problem = ({ children }: { children: ComponentChildren }) =>
  children ? <p class="problem" role="alert">{children}</p> : null;

export function Stepper(props: { value: number; max: number; label: string; onChange: (n: number) => void }) {
  const set = (n: number) => props.onChange(Math.min(props.max, Math.max(0, Math.trunc(n) || 0)));
  return (
    <div class="stepper">
      <button type="button" onClick={() => set(props.value - 1)} aria-label="One fewer">−</button>
      <input
        inputMode="numeric"
        aria-label={props.label}
        value={props.value}
        onFocus={(e) => e.currentTarget.select()}
        onInput={(e) => set(Number(e.currentTarget.value))}
      />
      <button type="button" onClick={() => set(props.value + 1)} aria-label="One more">+</button>
    </div>
  );
}

export function GameStatus({ missing, online }: { missing: boolean; online: boolean }) {
  if (missing)
    return (
      <main class="page">
        <h1>No game with that code</h1>
        <p>Check the code on the projector and try again.</p>
        <a class="button" href={link("/")}>Enter a code</a>
      </main>
    );
  return <main class="page"><p>{online ? "Loading the game…" : "Can't reach the server. Trying again…"}</p></main>;
}
