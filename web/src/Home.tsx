import { useState } from "preact/hooks";
import { call, getLastGame, useAction } from "./api.ts";
import { Problem } from "./ui.tsx";
import { asset } from "./env.ts";

export function Home() {
  const [code, setCode] = useState("");
  const { busy, error, run } = useAction();
  const last = getLastGame();
  return (
    <main class="page">
      <div class="cover"><img class="logo" src={asset("graphics/logo.webp")} alt="Mega Empires" /></div>
      <h1>Join a game</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await call(`/games/${code}`);
            location.href = `/play/${code}`;
          });
        }}
      >
        <label>
          Game code, shown on the projector
          <input
            class="code-input"
            value={code}
            maxLength={5}
            autoComplete="off"
            autoCapitalize="characters"
            spellcheck={false}
            onInput={(e) => setCode(e.currentTarget.value.toUpperCase().replace(/[^A-Z]/g, ""))}
          />
        </label>
        <button class="primary" disabled={busy || code.length !== 5}>Join</button>
        <Problem>{error}</Problem>
      </form>
      {last && <a class="button" href={`/play/${last}`}>Return to game {last}</a>}
      <p class="quiet"><a href="/host">Host a game</a></p>
    </main>
  );
}
