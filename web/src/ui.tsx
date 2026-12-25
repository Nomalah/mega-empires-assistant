import type { ComponentChildren } from "preact";
import { EMPIRES } from "../../shared/data.ts";

/** Neighbouring empires get clearly different hues. */
export const empireColor = (id: string) => {
  const i = EMPIRES.findIndex((e) => e.id === id);
  return `oklch(${i % 2 ? 0.8 : 0.7} 0.13 ${(i * 137.5) % 360})`;
};

export const Swatch = ({ empire }: { empire: string }) => (
  <span class="swatch" style={{ background: empireColor(empire) }} aria-hidden="true" />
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
        <a class="button" href="/">Enter a code</a>
      </main>
    );
  return <main class="page"><p>{online ? "Loading the game…" : "Can't reach the server. Trying again…"}</p></main>;
}
