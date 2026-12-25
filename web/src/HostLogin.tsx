import { useEffect, useState } from "preact/hooks";
import { empiresIn, PHASES, SETS, type SetId } from "../../shared/data.ts";
import type { Config } from "../../shared/game.ts";
import { call, setHostToken, useAction } from "./api.ts";
import { link } from "./env.ts";
import { Problem } from "./ui.tsx";

interface Summary {
  code: string;
  hostToken: string;
  createdAt: number;
  status: string;
  turn: number;
  people: number;
}

function open(code: string, token: string) {
  setHostToken(code, token);
  location.href = link(`/display/${code}`);
}

export function HostLogin() {
  const [password, setPassword] = useState("");
  const [games, setGames] = useState<Summary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const { busy, error, run } = useAction();

  const logIn = () =>
    run(async () => {
      const result = await call<{ games: Summary[] }>("/host/login", { password });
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
        <p>Log in on the computer that runs the projector. You can also log in on your own phone.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void logIn();
          }}
        >
          <label>
            Host password
            <input type="password" autoComplete="current-password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} />
          </label>
          <button class="primary" disabled={busy || !password}>Log in</button>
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
            <button onClick={() => open(g.code, g.hostToken)}>Open</button>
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
  });
  const { busy, error, run } = useAction();

  const most = empiresIn(sets).length;
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  return (
    <main class="page wide">
      <h1>Set up a game</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const made = await call<{ code: string; hostToken: string }>("/host/games", { password, config: { ...rules, sets } });
            open(made.code, made.hostToken);
          });
        }}
      >
        <fieldset>
          <legend>Which sets are you playing with?</legend>
          {SETS.map((s) => (
            <label class="check" key={s.id}>
              <input type="checkbox" checked={sets.includes(s.id)} onChange={() => setSets(toggle(sets, s.id))} />
              {s.name}
            </label>
          ))}
          <p class="quiet">
            {most === 0 ? "Choose at least one set with empires." : `Up to ${most} players. The empires in play are set from the number of people once everyone has joined.`}
          </p>
        </fieldset>

        <fieldset>
          <legend>Which A.S.T. are you using?</legend>
          <label class="check"><input type="radio" name="ast" checked={!rules.expert} onChange={() => setRules({ ...rules, expert: false })} />Basic</label>
          <label class="check"><input type="radio" name="ast" checked={rules.expert} onChange={() => setRules({ ...rules, expert: true })} />Expert</label>
        </fieldset>

        <fieldset>
          <legend>How should people move?</legend>
          <label class="check"><input type="radio" name="move" checked={rules.movement === "together"} onChange={() => setRules({ ...rules, movement: "together" })} />Everyone at once, with their place in the order shown</label>
          <label class="check"><input type="radio" name="move" checked={rules.movement === "ordered"} onChange={() => setRules({ ...rules, movement: "ordered" })} />One at a time, in census order</label>
        </fieldset>

        <details>
          <summary>Phases</summary>
          <label class="check">
            <input type="checkbox" checked={rules.autoAdvance} onChange={() => setRules({ ...rules, autoAdvance: !rules.autoAdvance })} />
            Go to the next phase as soon as everyone has confirmed
          </label>
          <h2>Phases that every player confirms</h2>
          <p class="quiet">You move the other phases on yourself.</p>
          <div class="columns">
            {PHASES.map((p, i) => (
              <label class="check" key={p.name}>
                <input
                  type="checkbox"
                  checked={rules.confirm[i]}
                  disabled={!!p.input}
                  onChange={() => setRules({ ...rules, confirm: rules.confirm.with(i, !rules.confirm[i]) })}
                />
                {i + 1}. {p.name}
              </label>
            ))}
          </div>
        </details>

        <Problem>{error}</Problem>
        <button class="primary" disabled={busy || most === 0}>Create the game code</button>
      </form>
    </main>
  );
}
