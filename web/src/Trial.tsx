import { useEffect, useRef, useState } from "preact/hooks";
import { useAction, useGame } from "./api.ts";
import { asset, link } from "./env.ts";
import { addRobots, moveRobots, roomFor } from "./local.ts";
import { Problem } from "./ui.tsx";

// Only the trial version for GitHub Pages uses this file.

export function TrialHome() {
  return (
    <main class="page">
      <div class="cover" style={{ paddingBottom: "4rem" }}><img class="logo" src={asset("graphics/logo.webp")} alt="Mega Empires" /></div>
      <p>Trial version. The game runs in this browser only, against simulated players.</p>
      <a class="button primary" href={link("/host")}>Start a game</a>
      <p class="quiet">Joining from other phones, notifications and the host password need the real server.</p>
    </main>
  );
}

const VIEWS = [["display", "Projector"], ["host", "Host"], ["play", "Player"]] as const;

/** Switches between the three screens of a game, which normally are on different devices. */
export function TrialBar({ code, page }: { code: string; page: string }) {
  const { game } = useGame(code);
  const { busy, error, run } = useAction();
  const [count, setCount] = useState(8);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && moveRobots(code), 900);
    return () => clearInterval(timer);
  }, [code]);
  useEffect(() => {
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty("--bar", `${nav.current?.offsetHeight ?? 0}px`));
    observer.observe(nav.current!);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--bar");
    };
  }, []);

  const room = game?.status === "lobby" ? roomFor(game) : 0;
  const adding = Math.min(count, room);
  return (
    <nav class="trial" ref={nav}>
      {room > 0 && (
        <form class="row" onSubmit={(e) => { e.preventDefault(); void run(() => addRobots(code, adding)); }}>
          <button disabled={busy}>Add simulated players</button>
          <select aria-label="How many" value={adding} onChange={(e) => setCount(Number(e.currentTarget.value))}>
            {Array.from({ length: room }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </form>
      )}
      <Problem>{error}</Problem>
      <div class="tabs">
        <a href={link("/")}>Trial</a>
        {VIEWS.map(([id, name]) => <a key={id} href={link(`/${id}/${code}`)} aria-current={id === page ? "page" : undefined}>{name}</a>)}
      </div>
    </nav>
  );
}

const WIDTH = 1280;
const HEIGHT = 720;

/** The projector view shrunk to fit a phone. */
export function SmallProjector({ code }: { code: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setScale(entry!.contentRect.width / WIDTH));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <main class="small-projector">
      <div ref={box} style={{ height: `${HEIGHT * scale}px` }}>
        <iframe title="Projector view" src={`${location.pathname}?frame#/display/${code}`} width={WIDTH} height={HEIGHT} style={{ transform: `scale(${scale})` }} />
      </div>
      <p class="quiet">The projector view is made for a big screen. Turn your phone sideways to see more.</p>
    </main>
  );
}
