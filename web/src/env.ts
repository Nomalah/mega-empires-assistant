declare global {
  /** The trial version for GitHub Pages. It has no server: the whole game runs in one browser. Set in vite.config.ts. */
  const __TRIAL__: boolean;
}

/** The projector view, shown small inside a phone's page. */
export const FRAMED = __TRIAL__ && new URLSearchParams(location.search).has("frame");

export const asset = (path: string) => import.meta.env.BASE_URL + path;

// GitHub Pages only serves real files, so the trial keeps its address behind a #.
export const link = (path: string) => (__TRIAL__ ? `#${path}` : path);
export const currentPath = () => (__TRIAL__ ? location.hash.slice(1) : location.pathname);

export const PROJECTOR_TAB = "mega-empires-projector";
export const isPhone = () => matchMedia("(max-width: 900px)").matches;
