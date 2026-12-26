import { useRef, useState } from "preact/hooks";
import { getCalamity, type Effect } from "../../shared/calamities.ts";
import { ADVANCES, handLimit, RULES, type Family } from "../../shared/cheatsheet.ts";
import { PHASES } from "../../shared/data.ts";
import { RESOLUTION_PHASE, SELECTION_PHASE, stepNumber, type PublicGame } from "../../shared/game.ts";
import { calamitiesIn, familiesIn } from "../../shared/resolution.ts";

const FAMILY_NAMES: Record<Family, string> = { west: "West and East", far: "Far East" };

export const Effects = ({ list, title }: { list?: Effect[]; title?: string }) =>
  list && list.length > 0 ? (
    <dl class="effects">
      {title && <h3>{title}</h3>}
      {list.map((e) => <div key={e.advance}><dt>{e.advance}</dt><dd>{e.text}</dd></div>)}
    </dl>
  ) : null;

/** Opens a summary of the current phase, with the civilization advances that change something in it. */
export function RulesButton({ game, families = familiesIn(game) }: { game: PublicGame; families?: Family[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  const show = () => {
    setOpen(game.phase);
    dialog.current!.showModal();
  };
  return (
    <>
      <button type="button" class="rules-button" onClick={show}>Rules</button>
      <dialog ref={dialog} class="rules" onClose={() => setOpen(null)} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        {open !== null && (
          <div>
            <header>
              <select aria-label="Phase" value={open} onChange={(e) => setOpen(Number(e.currentTarget.value))}>
                {PHASES.map((p, i) => <option key={p.name} value={i}>{i + 1}. {p.name}</option>)}
              </select>
              <button type="button" onClick={() => dialog.current!.close()}>Close</button>
            </header>
            <PhaseRules key={open} game={game} phase={open} families={families} />
          </div>
        )}
      </dialog>
    </>
  );
}

function PhaseRules({ game, phase, families }: { game: PublicGame; phase: number; families: Family[] }) {
  const { text, far } = RULES[phase]!;
  const lines = [...text, ...(far && familiesIn(game).includes("far") ? far : [])];
  const several = families.length > 1;
  return (
    <div class="rules-text">
      <ul>{lines.map((line) => <li key={line}>{line.replace("{hand}", String(handLimit(game.players.length || game.config.empires.length)))}</li>)}</ul>
      {families.map((family) => {
        const list = ADVANCES[family].filter((e) => e.phase === phase);
        return list.length > 0 && (
          <section key={family}>
            <h2>If you have{several && ` (${FAMILY_NAMES[family]})`}</h2>
            <dl class="effects">
              {list.map((e, i) => <div key={i}><dt>{e.advance}{e.step !== undefined && <small> {stepNumber(phase, e.step)}</small>}</dt><dd>{e.text}</dd></div>)}
            </dl>
          </section>
        );
      })}
      {(phase === SELECTION_PHASE || phase === RESOLUTION_PHASE) && (
        <section>
          <h2>Calamities, in order</h2>
          {calamitiesIn(game).map(({ id }) => <CalamityText key={id} id={id} families={families} />)}
        </section>
      )}
    </div>
  );
}

function CalamityText({ id, families }: { id: string; families: Family[] }) {
  const c = getCalamity(id);
  const kind = c.kind === "minor" ? "Minor" : c.kind === "fixed" ? "Can't be traded" : "Tradeable";
  return (
    <details>
      <summary><b>{c.stack}</b> {c.name} <small>{kind}</small></summary>
      <p>{c.text}</p>
      {c.others && <p>You choose {c.others.count} other players: {c.others.text}</p>}
      {families.map((f) => <Effects key={f} list={c[f]} title={families.length > 1 && c[f] ? FAMILY_NAMES[f] : undefined} />)}
    </details>
  );
}
