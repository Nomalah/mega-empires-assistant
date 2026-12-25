import preact from "@preact/preset-vite";
import { defineConfig } from "vite";

// "vite build --mode pages" makes the trial version for GitHub Pages, which needs no server.
export default defineConfig(({ mode }) => ({
  base: mode === "pages" ? "/mega-empires-assistant/" : "/",
  // Used as a plain constant, so that the normal build leaves all of the trial out.
  define: { __TRIAL__: mode === "pages" },
  root: "web",
  plugins: [preact()],
  build: {
    outDir: mode === "pages" ? "../dist-pages" : "../dist",
    emptyOutDir: true,
  },
  server: {
    proxy: { "/api": "http://localhost:8080", "/ws": { target: "ws://localhost:8080", ws: true } },
  },
}));
