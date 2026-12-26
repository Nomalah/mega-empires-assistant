import "@fontsource/alegreya-sans-sc/800.css";
import "@fontsource/alegreya-sans/500.css";
import "@fontsource/alegreya-sans/800.css";
import "@fontsource/alegreya/700.css";
import "@fontsource/cinzel/700.css";
import "./styles.css";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Dealer } from "./Dealer.tsx";
import { Display } from "./Display.tsx";
import { currentPath, FRAMED } from "./env.ts";
import { Home } from "./Home.tsx";
import { HostLogin } from "./HostLogin.tsx";
import { HostPanel } from "./HostPanel.tsx";
import { Play } from "./Play.tsx";
import { registerWorker } from "./push.ts";
import { TrialBar, TrialHome } from "./Trial.tsx";

function App() {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    if (!__TRIAL__) return;
    const follow = () => {
      setPath(currentPath());
      scrollTo(0, 0);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const [, page, rawCode] = path.split("/");
  const code = rawCode?.toUpperCase();
  const screen = <Screen key={path} page={page} code={code} />;
  if (!__TRIAL__ || FRAMED || !page || !code) return screen;
  return <>{screen}<TrialBar key={code} code={code} page={page} /></>;
}

function Screen({ page, code }: { page?: string; code?: string }) {
  if (page === "play" && code) return <Play code={code} />;
  if (page === "dealer" && code) return <Dealer code={code} />;
  if (page === "display" && code) return <Display code={code} />;
  if (page === "host") return code ? <HostPanel code={code} /> : <HostLogin />;
  return __TRIAL__ ? <TrialHome /> : <Home />;
}

if (!__TRIAL__) registerWorker();
render(<App />, document.getElementById("app")!);
