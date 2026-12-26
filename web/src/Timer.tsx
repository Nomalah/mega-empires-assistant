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

/** Counts down to the end of a break, with the time of day it ends. */
export function BreakTimer({ game, onEnd }: { game: PublicGame; onEnd?: () => void }) {
  const { until } = game.break!;
  const left = Math.max(0, Math.ceil((until - useNow()) / 1000));
  useAtZero(left, onEnd);
  return (
    <div class={`timer break ${left === 0 ? "over" : ""}`}>
      {left > 0 && <time role="timer">{left >= 3600 ? `${Math.floor(left / 3600)}:${minutesAndSeconds(left % 3600).padStart(5, "0")}` : minutesAndSeconds(left)}</time>}
      <p>{left > 0 ? `Back at ${timeOfDay(until)}` : "The break is over. Come back to the table."}</p>
    </div>
  );
}

export const timeOfDay = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function useAtZero(left: number, onEnd?: () => void) {
  const before = useRef(left);
  useEffect(() => {
    if (left === 0 && before.current > 0) onEnd?.();
    before.current = left;
  }, [left]);
}

/** The Trade phase's countdown. Calls onEnd once when it reaches zero while the page is open. */
export function TradeTimer({ game, onEnd }: { game: PublicGame; onEnd?: () => void }) {
  const now = useNow();
  const left = Math.max(0, Math.ceil((game.tradeEndsAt! - (game.break?.since ?? now)) / 1000));
  useAtZero(left, onEnd);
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

/** A short sound for the projector: low drums for a calamity, rising notes for a new age. */
export function strike(kind: "calamity" | "age") {
  if (!audio || audio.state !== "running") return;
  const notes = kind === "calamity" ? [[0, 82, 0.9], [0.45, 73, 0.9], [0.9, 55, 1.6]] : [[0, 392, 0.5], [0.22, 523, 0.5], [0.44, 659, 0.5], [0.66, 784, 1.6]];
  for (const [delay, pitch, length] of notes as [number, number, number][]) {
    const at = audio.currentTime + delay;
    const tone = audio.createOscillator();
    const level = audio.createGain();
    tone.type = kind === "calamity" ? "sine" : "triangle";
    tone.frequency.setValueAtTime(kind === "calamity" ? pitch * 2 : pitch, at);
    if (kind === "calamity") tone.frequency.exponentialRampToValueAtTime(pitch / 2, at + 0.3);
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(kind === "calamity" ? 0.9 : 0.3, at + 0.02);
    level.gain.exponentialRampToValueAtTime(0.001, at + length);
    tone.connect(level).connect(audio.destination);
    tone.start(at);
    tone.stop(at + length);
  }
}
