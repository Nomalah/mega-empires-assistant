/** Map units per pixel. The browser smooths the enlarged picture, which makes it soft like fog. */
const SCALE = 5;
/** How far the fog reaches in from the edges of the board, in map units. */
const REACH = 62;

export type Panel = readonly [x: number, y: number, width: number, height: number];

/** Random values from 0 to 1 that change smoothly, and are the same every time. */
function noise(x: number, y: number): number {
  const at = (i: number, j: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const [u, v] = [smooth(x - i), smooth(y - j)];
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v);
}

const pictures = new Map<string, string>();

/** A picture of dark fog that rolls in over the outer edges of these panels, but not over the seams between them. */
export function fogOver(panels: readonly Panel[], x: number, y: number, width: number, height: number): string {
  const key = JSON.stringify(panels);
  const known = pictures.get(key);
  if (known !== undefined) return known;
  // One extra pixel on each side counts as outside the board.
  const w = Math.ceil(width / SCALE) + 2;
  const h = Math.ceil(height / SCALE) + 2;
  const distance = new Float32Array(w * h);
  for (const [px, py, pw, ph] of panels)
    for (let j = Math.round((py - y) / SCALE) + 1; j <= Math.round((py + ph - y) / SCALE); j++)
      distance.fill(1e6, j * w + Math.round((px - x) / SCALE) + 1, j * w + Math.round((px + pw - x) / SCALE) + 1);
  // Distance to the nearest edge, spread down and right and then up and left.
  const spread = (i: number, step: number) => {
    distance[i] = Math.min(distance[i]!, distance[i - step]! + 1, distance[i - step * w]! + 1, distance[i - step * (w + 1)]! + 1.4, distance[i - step * (w - 1)]! + 1.4);
  };
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) spread(j * w + i, 1);
  for (let j = h - 2; j > 0; j--) for (let i = w - 2; i > 0; i--) spread(j * w + i, -1);

  const canvas = document.createElement("canvas");
  canvas.width = w - 2;
  canvas.height = h - 2;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(w - 2, h - 2);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const billow = 0.55 * noise(i / 17, j / 17) + 0.3 * noise(i / 7, j / 7) + 0.15 * noise(i / 3, j / 3);
      const depth = 1 - ((distance[j * w + i]! - 1) * SCALE) / (REACH * (0.35 + 1.3 * billow));
      const cover = Math.min(1, Math.max(0, depth) * 1.5);
      const shade = 8 + 34 * noise(i / 9 + 50, j / 9);
      image.data.set([shade, shade * 1.05, shade * 1.2, 245 * cover * cover * (3 - 2 * cover)], ((j - 1) * (w - 2) + i - 1) * 4);
    }
  context.putImageData(image, 0, 0);
  const picture = canvas.toDataURL();
  pictures.set(key, picture);
  return picture;
}
