import { useEffect, useState } from "preact/hooks";
import { empiresIn, PHASES, SETS, type SetId } from "../../shared/data.ts";
import { DEFAULT_TRADE_MINUTES, MAX_TRADE_MINUTES, RESOLUTION_PHASE, TRADE_CARDS_PHASE, TRADE_PHASE, type Config } from "../../shared/game.ts";
import { call, getHostName, setHostName, setHostToken, useAction } from "./api.ts";
import { isPhone, link, PROJECTOR_TAB } from "./env.ts";
import { Problem } from "./ui.tsx";

interface Summary {
  code: string;
  hostToken: string;
  createdAt: number;
  status: string;
  turn: number;
  people: number;
}

/**
 * Opens the projector view in its own tab, and the host view in this one.
 * The tab has to open during the click, before the game exists, or browsers block it.
 */
async function openGame(find: () => Promise<{ code: string; hostToken: string }>) {
  const projector = isPhone() ? null : window.open("", PROJECTOR_TAB);
  try {
    const { code, hostToken } = await find();
    setHostToken(code, hostToken);
    if (projector) projector.location.href = new URL(link(`/display/${code}`), location.href).href;
    location.href = link(`/host/${code}`);
  } catch (e) {
    if (projector?.location.href === "about:blank") projector.close();
    throw e;
  }
}

export function HostLogin() {
  const [password, setPassword] = useState("");
  const [name, setName] = useState(getHostName);
  const [games, setGames] = useState<Summary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const { busy, error, run } = useAction();

  const logIn = () =>
    run(async () => {
      const result = await call<{ games: Summary[] }>("/host/login", { password });
      if (!__TRIAL__) setHostName(name.trim());
      setGames(result.games);
      setCreating(result.games.length === 0);
    });
  useEffect(() => {
    if (__TRIAL__) void logIn();
  }, []);

  if (!games && __TRIAL__) return <main class="page"><Problem>{error}</Problem></main>;
  if (!games)
    return (
      <main class="page">
        <h1>Host a game</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void logIn();
          }}
        >
          <label>
            Your name
            <input value={name} maxLength={24} autoComplete="given-name" onInput={(e) => setName(e.currentTarget.value)} />
          </label>
          <label>
            Host password
            <input type="password" autoComplete="current-password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} />
          </label>
          <button class="primary" disabled={busy || !password || !name.trim()}>Log in</button>
          <Problem>{error}</Problem>
        </form>
      </main>
    );

  if (creating) return <Setup password={password} />;

  return (
    <main class="page">
      <h1>Your games</h1>
      <button class="primary" onClick={() => setCreating(true)}>Set up a new game</button>
      <ul class="list">
        {games.map((g) => (
          <li key={g.code}>
            <span>
              <strong>{g.code}</strong> {g.status === "lobby" || g.status === "picking" ? "Waiting room" : g.status === "finished" ? "Finished" : `Turn ${g.turn}`}
              <small>{g.people} people, created {new Date(g.createdAt).toLocaleDateString()}</small>
            </span>
            <button onClick={() => void run(() => openGame(async () => g))}>Open</button>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Setup({ password }: { password: string }) {
  const [sets, setSets] = useState<SetId[]>(["west", "east"]);
  const [rules, setRules] = useState<Omit<Config, "sets" | "empires">>({
    expert: false,
    confirm: PHASES.map((p) => p.confirm),
    movement: "together",
    autoAdvance: true,
    skipWithoutCities: true,
    moments: true,
    tradeMinutes: DEFAULT_TRADE_MINUTES,
  });
  const { busy, error, run } = useAction();

  const most = empiresIn(sets).length;
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  return (
    <main class="page wide">
      <h1>Set up a game</h1>
      <form class="setup sheet"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => openGame(() => call("/host/games", { password, config: { ...rules, sets } })));
        }}
      >
        <fieldset>
          <legend>Sets</legend>
          {SETS.map((s) => (
            <label class="check" key={s.id}>
              <input type="checkbox" checked={sets.includes(s.id)} onChange={() => setSets(toggle(sets, s.id))} />
              {s.name}
            </label>
          ))}
          <p class="quiet">
            {most === 0 ? "Choose at least one set with empires." : `Up to ${most} players.`}
          </p>
        </fieldset>

        <fieldset>
          <legend>A.S.T.</legend>
          <label class="check"><input type="radio" name="ast" checked={!rules.expert} onChange={() => setRules({ ...rules, expert: false })} />Basic</label>
          <label class="check"><input type="radio" name="ast" checked={rules.expert} onChange={() => setRules({ ...rules, expert: true })} />Expert</label>
        </fieldset>

        <fieldset>
          <legend>Movement</legend>
          <label class="check"><input type="radio" name="move" checked={rules.movement === "together"} onChange={() => setRules({ ...rules, movement: "together" })} />Everyone at once</label>
          <label class="check"><input type="radio" name="move" checked={rules.movement === "ordered"} onChange={() => setRules({ ...rules, movement: "ordered" })} />One at a time, in census order</label>
        </fieldset>

        <fieldset>
          <legend>Trade timer</legend>
          <label class="check">
            <input type="number" min={1} max={MAX_TRADE_MINUTES} required value={rules.tradeMinutes} onInput={(e) => setRules({ ...rules, tradeMinutes: e.currentTarget.valueAsNumber })} />
            minutes
          </label>
        </fieldset>

        <fieldset>
          <legend>Projector</legend>
          <label class="check">
            <input type="checkbox" checked={rules.moments} onChange={() => setRules({ ...rules, moments: !rules.moments })} />
            Show new ages and major calamities large, with sound
          </label>
        </fieldset>

        <fieldset class="all">
          <legend>Phases players confirm</legend>
          <label class="check">
            <input type="checkbox" checked={rules.autoAdvance} onChange={() => setRules({ ...rules, autoAdvance: !rules.autoAdvance })} />
            Move on as soon as everyone has confirmed
          </label>
          <label class="check">
            <input type="checkbox" checked={rules.skipWithoutCities} onChange={() => setRules({ ...rules, skipWithoutCities: !rules.skipWithoutCities })} />
            Skip phases 6 to 12 while nobody has a city
          </label>
          <div class="columns">
            {PHASES.map((p, i) => i !== TRADE_PHASE && i !== RESOLUTION_PHASE && (
              <label class="check" key={p.name}>
                <input
                  type="checkbox"
                  checked={rules.confirm[i]}
                  disabled={!!p.input && p.input !== "calamities"}
                  onChange={() => setRules({ ...rules, confirm: rules.confirm.with(i, !rules.confirm[i]) })}
                />
                {i + 1}. {i === TRADE_CARDS_PHASE ? "Buying trade cards" : p.input === "calamities" ? "Calamities, with a guide in phase 9" : p.name}
              </label>
            ))}
          </div>
        </fieldset>

        <Problem>{error}</Problem>
        <button class="primary" disabled={busy || most === 0}>Create the game code</button>
      </form>
    </main>
  );
}
