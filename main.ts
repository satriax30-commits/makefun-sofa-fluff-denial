// "Sofa Fluff Denial" — make.fun image bounty entry.
//
// A golden retriever sits proudly, chest out, amid exploded sofa cushion
// fluff, pretending it never touched the cushion. Editorial-cartoon style:
// one focal joke (dog + wrecked cushion), a speech bubble delivering the
// denial — "It wasn't me." — warm living-room light, flat-shaded with soft
// edges. Drawn entirely in code — no image assets, no randomness, no clock,
// no network — so every run writes the same bytes.
//
// Node 22, standard library only. Run it with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

// ---------------------------------------------------------------- canvas --

const W = 1024;
const H = 1024;
const img = new Uint8ClampedArray(W * H * 3);

const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// Seeded generator (mulberry32). Deterministic by construction; the image
// never changes between runs.
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261216);

// Blend one pixel toward a colour (alpha 0..1).
function px(x: number, y: number, r: number, g: number, b: number, a = 1): void {
  const ix = x | 0;
  const iy = y | 0;
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
  const i = (iy * W + ix) * 3;
  if (a >= 1) {
    img[i] = r;
    img[i + 1] = g;
    img[i + 2] = b;
  } else {
    img[i] = img[i] + (r - img[i]) * a;
    img[i + 1] = img[i + 1] + (g - img[i + 1]) * a;
    img[i + 2] = img[i + 2] + (b - img[i + 2]) * a;
  }
}

// Add light to one pixel (additive glow), clamped.
function addPx(x: number, y: number, r: number, g: number, b: number, a = 1): void {
  const ix = x | 0;
  const iy = y | 0;
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
  const i = (iy * W + ix) * 3;
  img[i] = clamp(img[i] + r * a, 0, 255);
  img[i + 1] = clamp(img[i + 1] + g * a, 0, 255);
  img[i + 2] = clamp(img[i + 2] + b * a, 0, 255);
}

// ---------------------------------------------------------------- shapes --

type RGB = [number, number, number];

// Filled disc with a half-pixel soft edge.
function disc(
  cx: number,
  cy: number,
  rad: number,
  c: RGB,
  a = 1,
  additive = false,
): void {
  const x0 = Math.max(0, Math.floor(cx - rad - 1));
  const x1 = Math.min(W - 1, Math.ceil(cx + rad + 1));
  const y0 = Math.max(0, Math.floor(cy - rad - 1));
  const y1 = Math.min(H - 1, Math.ceil(cy + rad + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const edge = clamp(rad + 0.5 - d, 0, 1) * a;
      if (edge <= 0) continue;
      if (additive) addPx(x, y, c[0], c[1], c[2], edge);
      else px(x, y, c[0], c[1], c[2], edge);
    }
  }
}

// Additive radial glow: colour fades with the square of the distance.
function glow(cx: number, cy: number, rad: number, c: RGB, strength = 1): void {
  const x0 = Math.max(0, Math.floor(cx - rad));
  const x1 = Math.min(W - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad));
  const y1 = Math.min(H - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / rad;
      if (d >= 1) continue;
      const fall = (1 - d) * (1 - d);
      addPx(x, y, c[0], c[1], c[2], fall * strength);
    }
  }
}

// Even-odd scanline fill for any polygon.
function fillPoly(pts: [number, number][], c: RGB, a = 1, additive = false): void {
  let minX = W;
  let maxX = -1;
  let minY = H;
  let maxY = -1;
  for (const [x, y] of pts) {
    minX = Math.min(minX, Math.floor(x));
    maxX = Math.max(maxX, Math.ceil(x));
    minY = Math.min(minY, Math.floor(y));
    maxY = Math.max(maxY, Math.ceil(y));
  }
  minX = clamp(minX, 0, W - 1);
  maxX = clamp(maxX, 0, W - 1);
  minY = clamp(minY, 0, H - 1);
  maxY = clamp(maxY, 0, H - 1);
  const n = pts.length;
  for (let y = minY; y <= maxY; y++) {
    const yc = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % n];
      if ((y0 <= yc && y1 > yc) || (y1 <= yc && y0 > yc)) {
        xs.push(x0 + ((yc - y0) / (y1 - y0)) * (x1 - x0));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(minX, Math.ceil(xs[k] - 0.5));
      const xb = Math.min(maxX, Math.floor(xs[k + 1] - 0.5));
      for (let x = xa; x <= xb; x++) {
        if (additive) addPx(x, y, c[0], c[1], c[2], a);
        else px(x, y, c[0], c[1], c[2], a);
      }
    }
  }
}

// Thick line with soft round caps, from the point-to-segment distance.
function thickLine(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w: number,
  c: RGB,
  a = 1,
  additive = false,
): void {
  const pad = w / 2 + 1;
  const bx0 = Math.max(0, Math.floor(Math.min(x0, x1) - pad));
  const bx1 = Math.min(W - 1, Math.ceil(Math.max(x0, x1) + pad));
  const by0 = Math.max(0, Math.floor(Math.min(y0, y1) - pad));
  const by1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1) + pad));
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      let t = ((cx - x0) * dx + (cy - y0) * dy) / len2;
      t = clamp(t, 0, 1);
      const d = Math.hypot(cx - (x0 + dx * t), cy - (y0 + dy * t));
      const edge = clamp(w / 2 + 0.5 - d, 0, 1) * a;
      if (edge <= 0) continue;
      if (additive) addPx(x, y, c[0], c[1], c[2], edge);
      else px(x, y, c[0], c[1], c[2], edge);
    }
  }
}

// Axis-aligned rectangle with softly rounded corners, filled.
function roundRect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  c: RGB,
  a = 1,
): void {
  fillPoly(
    [
      [x + r, y],
      [x + w - r, y],
      [x + w, y + r],
      [x + w, y + h - r],
      [x + w - r, y + h],
      [x + r, y + h],
      [x, y + h - r],
      [x, y + r],
    ],
    c,
    a,
  );
  disc(x + r, y + r, r, c, a);
  disc(x + w - r, y + r, r, c, a);
  disc(x + r, y + h - r, r, c, a);
  disc(x + w - r, y + h - r, r, c, a);
}

// Filled ellipse, optionally rotated (angle in radians), soft edge.
function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  c: RGB,
  a = 1,
  ang = 0,
  additive = false,
): void {
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const rad = Math.max(rx, ry) + 1;
  const x0 = Math.max(0, Math.floor(cx - rad));
  const x1 = Math.min(W - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad));
  const y1 = Math.min(H - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      const d = Math.hypot(u, v);
      const edge = clamp((1 - d) * 5 + 0.5, 0, 1) * a;
      if (edge <= 0) continue;
      if (additive) addPx(x, y, c[0], c[1], c[2], edge);
      else px(x, y, c[0], c[1], c[2], edge);
    }
  }
}

// An arc drawn as short thick-line segments.
function arc(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  w: number,
  c: RGB,
  a = 1,
): void {
  const steps = 24;
  let px0 = cx + Math.cos(a0) * r;
  let py0 = cy + Math.sin(a0) * r;
  for (let s = 1; s <= steps; s++) {
    const t = a0 + ((a1 - a0) * s) / steps;
    const x1 = cx + Math.cos(t) * r;
    const y1 = cy + Math.sin(t) * r;
    thickLine(px0, py0, x1, y1, w, c, a);
    px0 = x1;
    py0 = y1;
  }
}

// A soft irregular fluff puff: a cluster of small white discs.
function fluffPuff(cx: number, cy: number, r: number, a = 0.95): void {
  const FLUFF: RGB = [255, 253, 246];
  const SHADOW: RGB = [214, 206, 190];
  // Soft grey contact shadow just below the puff.
  disc(cx, cy + r * 0.28, r * 0.85, SHADOW, 0.35);
  disc(cx, cy, r * 0.62, FLUFF, a);
  for (let k = 0; k < 8; k++) {
    const ang = rand() * Math.PI * 2;
    const d = rand() * r * 0.78;
    disc(
      cx + Math.cos(ang) * d,
      cy + Math.sin(ang) * d * 0.72,
      r * (0.22 + rand() * 0.3),
      FLUFF,
      a * (0.75 + rand() * 0.25),
    );
  }
  for (let k = 0; k < 6; k++) {
    disc(
      cx + (rand() - 0.5) * r * 2.6,
      cy + (rand() - 0.5) * r * 1.7,
      1.5 + rand() * 2.5,
      FLUFF,
      0.85,
    );
  }
}

// ------------------------------------------------------------------ text --

// Tiny 5x7 bitmap font, only the glyphs the bubble needs.
const GLYPHS: Record<string, string[]> = {
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  t: ['..#..', '..#..', '.###.', '..#..', '..#..', '..#..', '..#..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  w: ['.....', '.....', '#...#', '#...#', '#.#.#', '#.#.#', '.#.#.'],
  a: ['.....', '.....', '.###.', '....#', '.####', '#...#', '.###.'],
  s: ['.....', '.....', '.####', '#....', '.###.', '....#', '####.'],
  n: ['.....', '.....', '##.#.', '#..##', '#...#', '#...#', '#...#'],
  "'": ['..#..', '..#..', '..#..', '.....', '.....', '.....', '.....'],
  m: ['.....', '.....', '##.##', '#.#.#', '#.#.#', '#.#.#', '#.#.#'],
  e: ['.....', '.....', '.###.', '#...#', '#####', '#....', '.###.'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
};

function drawText(text: string, x: number, y: number, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) {
      cx += 6 * scale;
      continue;
    }
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (g[row][col] === '#') {
          for (let dy = 0; dy < scale; dy++) {
            for (let dx = 0; dx < scale; dx++) {
              px(cx + col * scale + dx, y + row * scale + dy, c[0], c[1], c[2]);
            }
          }
        }
      }
    }
    cx += 6 * scale;
  }
}

// ---------------------------------------------------------------- scene ---

// Palette: warm cream living room, teal sofa, golden retriever, white fluff.
const WALL_TOP: RGB = [252, 236, 205];
const WALL_BOT: RGB = [238, 206, 164];
const FLOOR_TOP: RGB = [186, 136, 80];
const FLOOR_BOT: RGB = [150, 104, 54];
const RUG: RGB = [178, 74, 58];
const RUG_DK: RGB = [150, 58, 46];
const SOFA: RGB = [74, 128, 128];
const SOFA_DK: RGB = [52, 100, 100];
const SOFA_LT: RGB = [104, 158, 152];
const SOFA_LN: RGB = [38, 76, 76];
const CUSHION_TORN: RGB = [88, 140, 138];
const SPRING: RGB = [120, 118, 110];
const GOLD: RGB = [212, 164, 90];
const GOLD_DK: RGB = [178, 128, 58];
const GOLD_LT: RGB = [236, 196, 126];
const CREAM: RGB = [244, 222, 178];
const NOSE: RGB = [58, 38, 26];
const EYE_DK: RGB = [46, 30, 18];
const INK: RGB = [52, 44, 36];
const FLUFF: RGB = [255, 253, 246];

// 1. Wall: vertical warm gradient, golden light from the top-left.
for (let y = 0; y < 660; y++) {
  const t = y / 659;
  const r = lerp(WALL_TOP[0], WALL_BOT[0], t);
  const g = lerp(WALL_TOP[1], WALL_BOT[1], t);
  const b = lerp(WALL_TOP[2], WALL_BOT[2], t);
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    img[i] = r;
    img[i + 1] = g;
    img[i + 2] = b;
  }
}
glow(200, 120, 420, [255, 244, 200], 0.22);

// 2. Floor: warm wood gradient below the skirting line.
for (let y = 660; y < H; y++) {
  const t = (y - 660) / (H - 1 - 660);
  const r = lerp(FLOOR_TOP[0], FLOOR_BOT[0], t);
  const g = lerp(FLOOR_TOP[1], FLOOR_BOT[1], t);
  const b = lerp(FLOOR_TOP[2], FLOOR_BOT[2], t);
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    img[i] = r;
    img[i + 1] = g;
    img[i + 2] = b;
  }
}
// Wood plank seams.
for (let y = 700; y < H; y += 56) thickLine(0, y, W, y, 2, [128, 88, 44], 0.5);

// 3. Rug under the scene.
ellipse(512, 880, 400, 118, RUG, 0.95);
ellipse(512, 880, 340, 92, RUG_DK, 0.5);

// 4. Sofa: backrest, arms, base. The left cushion has exploded.
roundRect(90, 420, 844, 250, 34, SOFA);
roundRect(90, 420, 844, 60, 30, SOFA_LT, 0.55); // top highlight
// Backrest buttons.
for (const bx of [220, 420, 620, 800]) disc(bx, 500, 9, SOFA_DK, 0.9);
// Arms.
roundRect(84, 480, 110, 240, 30, SOFA_DK);
roundRect(830, 480, 110, 240, 30, SOFA_DK);
roundRect(84, 480, 110, 44, 22, SOFA_LT, 0.6);
roundRect(830, 480, 110, 44, 22, SOFA_LT, 0.6);
// Base + short wooden legs.
roundRect(90, 640, 844, 70, 16, SOFA_DK);
for (const lx of [140, 884]) roundRect(lx, 706, 26, 34, 6, [120, 80, 44]);

// 5. Right cushion: intact, slightly squashed, with a button tuft.
roundRect(560, 590, 268, 92, 26, SOFA);
disc(694, 636, 10, SOFA_DK, 0.9);
thickLine(580, 600, 810, 600, 3, SOFA_LT, 0.5);

// 6. Left cushion: EXPLODED. Torn fabric flaps, exposed springs, fluff
//    bursting upward and spilling over the seat.
fillPoly(
  [
    [196, 600],
    [300, 560],
    [360, 620],
    [320, 676],
    [220, 680],
  ],
  CUSHION_TORN,
);
fillPoly(
  [
    [300, 560],
    [380, 590],
    [340, 660],
    [300, 640],
  ],
  SOFA_DK,
);
// Torn flap hanging off the front edge.
fillPoly(
  [
    [240, 660],
    [330, 650],
    [360, 700],
    [300, 726],
    [230, 706],
  ],
  CUSHION_TORN,
);
thickLine(240, 660, 330, 650, 3, SOFA_LN, 0.8);
// Exposed zig-zag springs where the cushion split open.
for (let s = 0; s < 3; s++) {
  const sy = 596 + s * 16;
  let px0 = 210;
  let py0 = sy;
  for (let k = 1; k <= 8; k++) {
    const x1 = 210 + k * 18;
    const y1 = sy + (k % 2 === 0 ? -7 : 7);
    thickLine(px0, py0, x1, y1, 3, SPRING, 0.95);
    px0 = x1;
    py0 = y1;
  }
}
// The big fluff burst above the wrecked cushion.
fluffPuff(270, 420, 92);
fluffPuff(190, 500, 64);
fluffPuff(350, 470, 70);
fluffPuff(300, 350, 56);
fluffPuff(150, 580, 48);
fluffPuff(400, 560, 44);
// Fluff spilling over the seat and onto the floor, left side.
fluffPuff(250, 700, 52);
fluffPuff(170, 760, 40);
fluffPuff(330, 740, 36);

// 7. Floating fluff drifting through the air (seeded, fixed order).
for (let k = 0; k < 14; k++) {
  const fx = 120 + rand() * 780;
  const fy = 180 + rand() * 380;
  fluffPuff(fx, fy, 10 + rand() * 16, 0.9);
}

// 8. Golden retriever, sitting proudly in the middle of the mess.
// Soft ground shadow.
ellipse(512, 922, 190, 34, [90, 60, 30], 0.35);
// Tail curling around the right side.
arc(648, 880, 66, -0.4, 1.5, 34, GOLD_DK);
arc(648, 880, 66, -0.4, 1.5, 22, GOLD);
// Body: sitting, chest puffed out. Chest patch kept light but translucent
// so the golden body still reads as one solid dog, not a pale blob.
ellipse(512, 740, 168, 190, GOLD);
ellipse(512, 762, 88, 132, GOLD_LT, 0.55); // proud chest
ellipse(512, 700, 120, 90, CREAM, 0.35); // neck ruff
// Back legs / haunches tucked at the sides.
ellipse(380, 860, 62, 78, GOLD_DK, 0.9);
ellipse(644, 860, 62, 78, GOLD_DK, 0.9);
// Front legs, straight and planted, paws together — darker outline first
// so each leg reads separately against the body.
roundRect(435, 777, 68, 146, 28, GOLD_DK);
roundRect(521, 777, 68, 146, 28, GOLD_DK);
roundRect(438, 780, 62, 140, 26, GOLD);
roundRect(524, 780, 62, 140, 26, GOLD);
ellipse(469, 916, 36, 20, GOLD_LT);
ellipse(555, 916, 36, 20, GOLD_LT);
thickLine(469, 900, 469, 928, 2, GOLD_DK, 0.7);
thickLine(555, 900, 555, 928, 2, GOLD_DK, 0.7);

// Head: big, held high, slightly tilted in innocent pride.
disc(512, 470, 152, GOLD);
// Floppy ears, darker gold, hanging on both sides.
fillPoly(
  [
    [372, 400],
    [420, 360],
    [452, 420],
    [440, 540],
    [392, 560],
    [366, 480],
  ],
  GOLD_DK,
);
fillPoly(
  [
    [652, 400],
    [604, 360],
    [572, 420],
    [584, 540],
    [632, 560],
    [658, 480],
  ],
  GOLD_DK,
);
// Forehead tuft.
fillPoly(
  [
    [480, 330],
    [512, 306],
    [544, 330],
    [528, 356],
    [496, 356],
  ],
  GOLD_LT,
);
// Muzzle: lighter, broad, proud.
ellipse(512, 528, 88, 62, CREAM);
ellipse(512, 540, 66, 42, GOLD_LT, 0.8);
// Nose: big dark nose, slightly tilted up.
ellipse(512, 496, 32, 24, NOSE);
disc(500, 488, 6, [120, 90, 70], 0.8); // nose shine
// Mouth: small smug closed smile under the nose.
arc(512, 528, 26, 0.25, Math.PI - 0.25, 4, NOSE, 0.9);
// Eyes: wide, innocent, glancing up and to the side — "who, me?"
ellipse(452, 442, 28, 32, [255, 252, 244]);
ellipse(572, 442, 28, 32, [255, 252, 244]);
disc(458, 438, 12, EYE_DK);
disc(578, 438, 12, EYE_DK);
disc(462, 434, 4, [255, 255, 255]);
disc(582, 434, 4, [255, 255, 255]);
// Raised eyebrows — the picture of innocence.
arc(452, 408, 30, Math.PI * 1.15, Math.PI * 1.85, 5, GOLD_DK, 0.9);
arc(572, 408, 30, Math.PI * 1.15, Math.PI * 1.85, 5, GOLD_DK, 0.9);
// Blush of pride on the cheeks.
disc(428, 510, 16, [232, 150, 110], 0.45);
disc(596, 510, 16, [232, 150, 110], 0.45);

// 9. Fluff ON the dog — the evidence it denies: a puff on its head,
//    one stuck on its nose, a dusting on its chest.
fluffPuff(468, 332, 26, 0.95);
fluffPuff(540, 478, 12, 0.95);
fluffPuff(470, 700, 18, 0.9);
fluffPuff(560, 720, 14, 0.9);
// Fluff piled around the paws.
fluffPuff(400, 928, 34, 0.95);
fluffPuff(624, 932, 30, 0.95);
fluffPuff(512, 946, 26, 0.95);

// 10. Speech bubble, top right: the denial itself.
// Tail first (behind the bubble body), pointing down at the dog.
fillPoly(
  [
    [700, 158],
    [762, 158],
    [600, 330],
  ],
  [255, 255, 255],
);
thickLine(700, 158, 600, 330, 3, INK, 0.7);
thickLine(762, 158, 600, 330, 3, INK, 0.7);
// Bubble body with a dark outline.
roundRect(648, 68, 312, 100, 26, INK);
roundRect(654, 74, 300, 88, 22, [255, 255, 255]);
drawText("It wasn't me.", 688, 104, 3, INK);

// 11. Warm light wash over the whole scene, top-left.
glow(180, 100, 500, [255, 240, 190], 0.22);

// ---------------------------------------------------------------- PNG ------

// CRC-32 (IEEE) over a buffer, table built once.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

// Per-row PNG filter choice: for each row, try None, Sub, Up, Average and
// Paeth, keep the one whose filtered bytes sum smallest in magnitude.
// (Row 0 has no row above it, so Up/Average/Paeth fall back to None/Sub.)
function filteredRows(): Buffer {
  const stride = W * 3;
  const rows = Buffer.alloc((stride + 1) * H);
  const prev = Buffer.alloc(stride);
  const cur = Buffer.from(img);
  for (let y = 0; y < H; y++) {
    const row = cur.subarray(y * stride, (y + 1) * stride);
    const variants: Buffer[] = [];
    for (let f = 0; f <= 4; f++) {
      const v = Buffer.alloc(stride);
      for (let x = 0; x < stride; x++) {
        const a = x >= 3 ? row[x - 3] : 0;
        const b = y > 0 ? prev[x] : 0;
        const c = y > 0 && x >= 3 ? prev[x - 3] : 0;
        let pred = 0;
        if (f === 1) pred = a;
        else if (f === 2) pred = b;
        else if (f === 3) pred = (a + b) >> 1;
        else if (f === 4) {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
        v[x] = (row[x] - pred) & 0xff;
      }
      variants.push(v);
    }
    let best = 0;
    let bestScore = Infinity;
    for (let f = 0; f <= 4; f++) {
      let score = 0;
      const v = variants[f];
      for (let x = 0; x < stride; x++) {
        const s = v[x] > 127 ? v[x] - 256 : v[x];
        score += s < 0 ? -s : s;
      }
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    const outOff = y * (stride + 1);
    rows[outOff] = best;
    variants[best].copy(rows, outOff + 1);
    row.copy(prev);
  }
  return rows;
}

function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const idat = deflateSync(filteredRows(), { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------ run ---

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), encodePng());
