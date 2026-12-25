import type { ComponentChildren } from "preact";
import { getEmpire } from "../../shared/data.ts";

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
  <img class="swatch" src={`/graphics/tokens/${empire}.webp`} style={{ background: getEmpire(empire).color }} alt="" onError={retryImage} />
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
