import "@fontsource/alegreya-sans-sc/800.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/700.css";
import "./styles.css";
import { render } from "preact";
import { Display } from "./Display.tsx";
import { Home } from "./Home.tsx";
import { HostLogin } from "./HostLogin.tsx";
import { HostPanel } from "./HostPanel.tsx";
import { Play } from "./Play.tsx";
import { registerWorker } from "./push.ts";

function App() {
  const [, page, rawCode] = location.pathname.split("/");
  const code = rawCode?.toUpperCase();
  if (page === "play" && code) return <Play code={code} />;
  if (page === "display" && code) return <Display code={code} />;
  if (page === "host") return code ? <HostPanel code={code} /> : <HostLogin />;
  return <Home />;
}

registerWorker();
render(<App />, document.getElementById("app")!);
