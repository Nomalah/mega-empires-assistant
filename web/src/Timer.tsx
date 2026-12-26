import { useEffect, useRef, useState } from "preact/hooks";
import type { PublicGame } from "../../shared/game.ts";
import { serverNow } from "./api.ts";

export const minutesAndSeconds = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** The server's time, kept up to date. */
export function useNow() {
  const [, redraw] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => redraw((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, []);
  return serverNow();
}

/** The Trade phase's countdown. Calls onEnd once when it reaches zero while the page is open. */
export function TradeTimer({ game, onEnd }: { game: PublicGame; onEnd?: () => void }) {
  const left = Math.max(0, Math.ceil((game.tradeEndsAt! - useNow()) / 1000));
  const before = useRef(left);
  useEffect(() => {
    if (left === 0 && before.current > 0) onEnd?.();
    before.current = left;
  }, [left]);
  return (
    <div class={`timer ${left === 0 ? "over" : left <= 60 ? "soon" : ""}`}>
      <time role="timer">{minutesAndSeconds(left)}</time>
      {left === 0 && <p>Time's up. Finish the deal you're in, but don't start a new one.</p>}
    </div>
  );
}

let audio: AudioContext | undefined;
// Browsers only let a page make sound after someone has clicked or pressed a key on it.
for (const type of ["pointerdown", "keydown"])
  window.addEventListener(type, () => {
    audio ??= new AudioContext();
    void audio.resume();
  });

/** Rings a bell. */
export function ring(times = 5) {
  audio ??= new AudioContext();
  void audio.resume();
  for (let i = 0; i < times; i++)
    for (const [pitch, volume] of [[880, 0.4], [1320, 0.2], [2217, 0.1]] as const) {
      const at = audio.currentTime + i * 0.7;
      const tone = audio.createOscillator();
      const level = audio.createGain();
      tone.frequency.value = pitch;
      level.gain.setValueAtTime(volume, at);
      level.gain.exponentialRampToValueAtTime(0.001, at + 0.65);
      tone.connect(level).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.7);
    }
}
