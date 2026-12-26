import { useState } from "preact/hooks";
import { cardLines, empireName, isBuying, phaseTitle, type Player, type PublicGame } from "../../shared/game.ts";
import { blocksOf } from "../../shared/setups.ts";
import { useGame, useWakeLock } from "./api.ts";
import { link } from "./env.ts";
import { plural } from "./Events.tsx";
import { useHost } from "./HostPanel.tsx";
import { Bar, BlockSymbol, GameStatus, Problem } from "./ui.tsx";

const stacks = (cities: number) => (cities === 1 ? "stack 1" : `stacks 1 to ${cities}`);

/** For whoever deals the trade cards: who is next, and what they get. Each block can have its own dealer. */
export function Dealer({ code }: { code: string }) {
  const { game, online, missing } = useGame(code);
  const { isHost, busy, error, act } = useHost(code);
  const [picked, setPicked] = useState(0);
  useWakeLock();
  if (!isHost) return <main class="page"><h1>Log in as the host</h1><a class="button" href={link("/host")}>Log in</a></main>;
  if (missing || !game) return <GameStatus missing={missing} online={online} />;
  const dealing = game.step === "deal" || isBuying(game);
  const blockOf = blocksOf(game.players.map((p) => p.empire));
  const order = ["West", "East", "Far East"];
  const lines = cardLines(game).toSorted((a, b) => order.indexOf(blockOf.get(a[0]!.empire) ?? "") - order.indexOf(blockOf.get(b[0]!.empire) ?? ""));
  const index = Math.min(picked, lines.length - 1);
  const block = (line: Player[]) => blockOf.get(line[0]!.empire);
  return (
    <main class="page dealer">
      {!online && <p class="offline" role="status">Connection lost. Trying again…</p>}
      <header class="row">
        <h1>{game.status === "playing" ? `${phaseTitle(game).number} ${phaseTitle(game).name}` : "Trade cards"}</h1>
        <a class="button" href={link(`/host/${code}`)}>Host view</a>
      </header>
      <Problem>{error}</Problem>
      {game.status !== "playing" || !dealing ? (
        <p>This page shows who gets which trade cards in phase 6.</p>
      ) : game.break ? (
        <p class="hold">The game is on a break.</p>
      ) : (
        <>
          {lines.length > 1 && (
            <div class="lines" role="group" aria-label="Block">
              {lines.map((line, i) => (
                <button key={i} aria-pressed={i === index} onClick={() => setPicked(i)}>
                  {block(line) && <BlockSymbol block={block(line)!} />} {line.filter((p) => !p.confirmed).length || "✓"}
                </button>
              ))}
            </div>
          )}
          {lines[index] && <Line key={index} game={game} line={lines[index]} busy={busy} act={act} />}
        </>
      )}
    </main>
  );
}

function Line({ game, line, busy, act }: { game: PublicGame; line: Player[]; busy: boolean; act: (body: object) => Promise<boolean> }) {
  const buying = isBuying(game);
  const names = new Map(game.people.map((p) => [p.empire, p.name]));
  const next = line.find((p) => !p.confirmed);
  const last = line.findLast((p) => p.confirmed && p.cities > 0);
  const free = next && buying && next.wonder && next.cities < 9;
  return (
    <>
      <section class="sheet">
        {next ? (
          <>
            <p class="big"><strong>{names.get(next.empire) ?? empireName(next.empire)}</strong></p>
            <Bar empire={next.empire} />
            {buying
              ? <p>Sell cards from stack 9 for 15 treasury each. Civilization advances can add other stacks.{free && ` They also take 1 free card from a stack above ${next.cities}.`}</p>
              : <p class="big">{plural(next.cities, "card", "cards")}: <b>{stacks(next.cities)}</b></p>}
            <button class="primary" disabled={busy} onClick={() => void act({ type: "confirmFor", empire: next.empire, turn: game.turn, step: game.step })}>{buying ? "Done buying" : "Dealt"}</button>
          </>
        ) : <p class="big">{buying ? "Everyone here is done buying." : "Everyone here has their cards."}</p>}
        {!buying && last && <button disabled={busy} onClick={() => void act({ type: "undeal", empire: last.empire })}>Undo {names.get(last.empire) ?? empireName(last.empire)}</button>}
      </section>
      <ol class="queue">
        {line.map((p) => (
          <li key={p.empire}>
            <Bar empire={p.empire} player={names.get(p.empire)} done={p.confirmed} />
            <b>{buying ? "" : p.cities === 0 ? "none" : p.cities === 1 ? "1" : `1–${p.cities}`}</b>
          </li>
        ))}
      </ol>
      {!buying && <p class="quiet">If a stack is empty, deal a Water card.</p>}
    </>
  );
}
