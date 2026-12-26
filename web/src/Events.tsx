import { useState } from "preact/hooks";
import { getCalamity, victimCount } from "../../shared/calamities.ts";
import { MAX_CITIES, MAX_TOKENS } from "../../shared/data.ts";
import { empireName, type Player, type PublicGame } from "../../shared/game.ts";
import {
  askedForStock, calamitiesIn, choicesFor, choosing, currentCalamity, currentHeld, currentRevolt, familyOf, limitsIn, type Held, type Revolt,
} from "../../shared/resolution.ts";
import { Effects } from "./Rules.tsx";
import { Stepper } from "./ui.tsx";

// Tax revolts (1b) and calamities (phases 8 and 9), on the phones of the players.

type Confirm = (answer?: object) => void;
type NameOf = (empire: string) => string;

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const cities = (n: number) => plural(n, "city", "cities");
export const listOf = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Who has a name in the game, together with their empire. */
export const namer = (game: PublicGame): NameOf => {
  const names = new Map(game.people.map((p) => [p.empire, p.name]));
  return (empire) => (names.has(empire) ? `${names.get(empire)} (${empireName(empire)})` : empireName(empire));
};

/** How many of the revolting cities the beneficiary can take over. Pirates take the rest. */
export function splitRevolt(game: PublicGame, revolt: Revolt) {
  const gainer = game.players.find((p) => p.empire === revolt.gains);
  const taken = gainer ? Math.min(revolt.cities, MAX_CITIES - gainer.cities) : 0;
  return { taken, pirates: revolt.cities - taken };
}

/** One line on what is being resolved, for the projector, the host and everyone who isn't involved. */
export function eventText(game: PublicGame, nameOf: NameOf): string {
  const revolt = currentRevolt(game);
  if (revolt) {
    const who = `${nameOf(revolt.empire)} has a tax revolt.`;
    if (revolt.gains === undefined) return `${who} Checking who has the most tokens in stock.`;
    const { taken, pirates } = splitRevolt(game, revolt);
    return [who, taken > 0 && `${nameOf(revolt.gains!)} takes over ${cities(taken)}.`, pirates > 0 && `Pirates take ${cities(pirates)}.`].filter(Boolean).join(" ");
  }
  const held = currentHeld(game);
  const victims = listOf(held.map((h) => nameOf(h.empire)));
  if (game.step === "minor") return held.length > 0 ? held.map((h) => `${nameOf(h.empire)}: ${getCalamity(h.id).name}.`).join(" ") : "The minor calamities are over.";
  if (held.length === 0) return "All calamities are over.";
  const gains = held.flatMap((h) => h.gains ?? []);
  const others = held.flatMap((h) => h.victims ?? []);
  const chooser = choosing(game);
  return [
    !(chooser && held.length === 1) && `${held.length === 1 ? "Victim" : "Victims"}: ${victims}.`,
    getCalamity(held[0]!.id).beneficiary === "gains" && gains.length > 0 && `${listOf(gains.map(nameOf))} gains.`,
    askedForStock(game).length > 0 && "Checking who has the most tokens in stock.",
    chooser && `${nameOf(chooser.empire)} is choosing other players.`,
    others.length > 0 && `Also hit: ${listOf(others.map(nameOf))}.`,
  ].filter(Boolean).join(" ");
}

/** Phase 8: a player enters the calamities in their hand. */
export function SelectCalamities({ game, player, busy, nameOf, confirm }: { game: PublicGame; player: Player; busy: boolean; nameOf: NameOf; confirm: Confirm }) {
  const [held, setHeld] = useState<{ id: string; from: string }[]>([]);
  const limits = limitsIn(game);
  const open = calamitiesIn(game).filter((c) => !held.some((h) => h.id === c.id));
  const stacks = [...new Set(open.map((c) => c.stack))];
  // With 3 or 4 players it doesn't matter who traded a card.
  const askFrom = game.players.length > 4;
  return (
    <>
      <p class="todo">Enter every calamity in your hand. Nobody else sees them yet.</p>
      <p class="fine">
        You can keep {limits.total}{limits.major < limits.total && `, with ${limits.major} major ones at most`}{limits.tradeable < limits.major && `, with ${limits.tradeable} tradeable ones at most`}. The app picks what to discard at random.
        {game.players.length >= 12 && " Discard doubles yourself first, and keep the one from your own block."}
      </p>
      {held.length > 0 && (
        <ul class="held">
          {held.map((h) => {
            const calamity = getCalamity(h.id);
            return (
              <li key={h.id}>
                <strong>{calamity.name}</strong>
                {askFrom && calamity.kind === "tradeable" && (
                  <select aria-label={`Who traded you ${calamity.name}?`} value={h.from} onChange={(e) => setHeld(held.map((x) => (x === h ? { ...x, from: e.currentTarget.value } : x)))}>
                    <option value="?">Traded by…</option>
                    <option value="">Nobody, I drew it</option>
                    {game.players.filter((p) => p !== player).map((p) => <option key={p.empire} value={p.empire}>{nameOf(p.empire)}</option>)}
                  </select>
                )}
                <button type="button" aria-label={`Remove ${calamity.name}`} onClick={() => setHeld(held.filter((x) => x !== h))}>×</button>
              </li>
            );
          })}
        </ul>
      )}
      <select
        aria-label="Add a calamity"
        value=""
        onChange={(e) => {
          const { value } = e.currentTarget;
          e.currentTarget.value = "";
          if (value) setHeld([...held, { id: value, from: askFrom && getCalamity(value).kind === "tradeable" ? "?" : "" }]);
        }}
      >
        <option value="">Add a calamity…</option>
        {stacks.map((stack) => (
          <optgroup key={stack} label={`Stack ${stack}`}>
            {open.filter((c) => c.stack === stack).map((c) => <option key={c.id} value={c.id}>{c.name}{c.kind === "minor" ? " (minor)" : ""}</option>)}
          </optgroup>
        ))}
      </select>
      <button class="primary" disabled={busy || held.some((h) => h.from === "?")} onClick={() => confirm({ held: held.map((h) => ({ id: h.id, from: h.from || null })) })}>
        {held.length === 0 ? "I have no calamities" : `Confirm ${plural(held.length, "calamity", "calamities")}`}
      </button>
    </>
  );
}

/** What a player entered in phase 8, and what they had to discard. */
export function KeptCalamities({ game, player }: { game: PublicGame; player: Player }) {
  const names = (list?: { empire: string; id: string }[]) => listOf((list ?? []).filter((h) => h.empire === player.empire).map((h) => getCalamity(h.id).name));
  const kept = names(game.calamities);
  const gone = names(game.discards);
  return (
    <>
      {gone && <p class="hold">You have too many. Discard {gone}, picked at random.</p>}
      <p><strong>{kept ? `You keep ${kept}.` : "You have no calamities."}</strong>{kept && " Put your cards face down."}</p>
    </>
  );
}

/** Lets a victim choose the other players a calamity hits. */
export function VictimPicker({ game, held, busy, nameOf, onChoose }: { game: PublicGame; held: Held; busy: boolean; nameOf: NameOf; onChoose: (victims: string[]) => void }) {
  const open = choicesFor(game, held);
  const count = Math.min(victimCount(getCalamity(held.id), game.players.length), open.length);
  const [chosen, setChosen] = useState<string[]>(() => Array<string>(count).fill(""));
  return (
    <div class="stack">
      {chosen.map((empire, i) => (
        <select key={i} aria-label={`Player ${i + 1}`} value={empire} onChange={(e) => setChosen(chosen.with(i, e.currentTarget.value))}>
          <option value="">Choose a player…</option>
          {open.map((id) => <option key={id} value={id} disabled={chosen.includes(id) && id !== empire}>{nameOf(id)}</option>)}
        </select>
      ))}
      <button class="primary" disabled={busy || chosen.includes("")} onClick={() => onChoose(chosen)}>Choose {count === 1 ? "this player" : "these players"}</button>
    </div>
  );
}

/** Tax revolts and calamities, one after another. */
export function EventTurn({ game, player, busy, nameOf, confirm, setCities }: {
  game: PublicGame; player: Player; busy: boolean; nameOf: NameOf; confirm: Confirm; setCities: (n: number) => void;
}) {
  const [stock, setStock] = useState(0);
  const [back, setBack] = useState(1);
  const me = player.empire;
  const revolt = currentRevolt(game);
  const calamity = currentCalamity(game);
  const held = currentHeld(game);
  const chooser = choosing(game);
  const own = held.filter((h) => h.empire === me);
  const chosen = held.find((h) => h.victims?.includes(me));
  const gains = held.filter((h) => h.gains === me);
  const family = familyOf(game, me);
  const asked = askedForStock(game).includes(me);

  if (asked)
    return (
      <form class="stack" onSubmit={(e) => { e.preventDefault(); confirm({ stock }); }}>
        <p>{eventText(game, nameOf)}</p>
        <p class="todo">You're tied for the most cities in stock. How many tokens do you have in stock?</p>
        <Stepper label="Tokens in stock" value={stock} max={MAX_TOKENS} onChange={setStock} />
        <button class="primary" disabled={busy}>Confirm {stock} in stock</button>
      </form>
    );

  if (revolt) {
    const { taken, pirates } = splitRevolt(game, revolt);
    const mine = revolt.empire === me;
    if (!mine && revolt.gains !== me) return <p class="waiting">{eventText(game, nameOf)}</p>;
    if (revolt.gains === undefined) return <p class="waiting">Your {revolt.cities === 1 ? "city revolts" : "cities revolt"}. {eventText(game, nameOf)}</p>;
    return (
      <>
        {mine ? <p class="big">{taken > 0 ? <><strong>{nameOf(revolt.gains!)}</strong> takes over <b>{taken}</b> of your cities.</> : "Nobody can take over your cities."}</p>
          : <p class="big">You take over <b>{taken}</b> {taken === 1 ? "city" : "cities"} from <strong>{nameOf(revolt.empire)}</strong>.</p>}
        <p>{taken > 0 && `${mine ? "They choose" : "You choose"} which. `}{pirates > 0 && `Pirates take ${cities(pirates)}.`}</p>
        {mine
          ? <button class="primary" disabled={busy} onClick={() => confirm()}>Done, the cities are replaced</button>
          : <p class="waiting">{nameOf(revolt.empire)} confirms once the cities are replaced. The app then updates both city counts.</p>}
      </>
    );
  }

  const count = (
    <div class="recount">
      <span>Your cities now</span>
      <button type="button" aria-label="One city fewer" disabled={busy || player.cities === 0} onClick={() => setCities(player.cities - 1)}>−</button>
      <b>{player.cities}</b>
      <button type="button" aria-label="One city more" disabled={busy || player.cities === MAX_CITIES} onClick={() => setCities(player.cities + 1)}>+</button>
    </div>
  );
  if (!calamity) {
    const open = own.some((h) => !h.done.includes(me));
    return (
      <>
        {own.map((h) => <div class="mine" key={h.id}><h2 class="event-name">{getCalamity(h.id).name}</h2><p>{getCalamity(h.id).text}</p></div>)}
        {open ? <button class="primary" disabled={busy} onClick={() => confirm()}>Done</button> : <p class="waiting">{own.length === 0 ? "You have no minor calamities." : "You're done."} The others are resolving theirs.</p>}
        {count}
      </>
    );
  }
  const done = held.some((h) => h.done.includes(me));
  const primary = own[0];
  if (!primary && !chosen && gains.length === 0)
    return <><p class="waiting">{eventText(game, nameOf)}</p>{count}</>;
  return (
    <>
      {primary ? <p>{calamity.text}</p> : chosen ? <p><strong>{nameOf(chosen.empire)} chose you.</strong> {calamity.others!.text}</p>
        : <p><strong>{calamity.beneficiary === "gains" ? `You gain from ${listOf(gains.map((h) => nameOf(h.empire)))}.` : `${listOf(gains.map((h) => nameOf(h.empire)))} can't choose you, because you're the beneficiary.`}</strong> {calamity.beneficiary === "gains" && `What happens to them: ${calamity.text}`}</p>}
      {(primary || chosen) && <Effects list={calamity[family]} />}
      {primary && calamity.beneficiary === "gains" && primary.gains !== undefined && <p><strong>Beneficiary: {primary.gains ? nameOf(primary.gains) : "nobody"}</strong></p>}
      {chooser === primary && primary ? (
        <><p class="todo">Choose who else it hits.</p><VictimPicker game={game} held={primary} busy={busy} nameOf={nameOf} onChoose={(victims) => confirm({ victims })} /></>
      ) : askedForStock(game).length > 0 || chooser ? <p class="waiting">{eventText(game, nameOf)}</p>
        : done || !(primary || chosen) ? <p class="waiting">{done && "You're done. "}{primary || chosen ? "The others are resolving theirs." : "They confirm once it's done."}</p>
        : (
          <>
            {primary && calamity.movesBack && (
              <label class="stock">Spaces back<select value={back} onChange={(e) => setBack(Number(e.currentTarget.value))}>{[0, 1, 2].map((n) => <option key={n}>{n}</option>)}</select></label>
            )}
            <button class="primary" disabled={busy} onClick={() => confirm({ back })}>{primary?.victims?.length ? "Done with my part" : "Done"}</button>
          </>
        )}
      {count}
    </>
  );
}
