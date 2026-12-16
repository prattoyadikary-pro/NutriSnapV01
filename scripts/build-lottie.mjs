// Builds NutriSnap's Lottie illustrations from simple shapes.
// Run: node scripts/build-lottie.mjs   → writes assets/lottie/*.json
//
// These are original, lightweight placeholders (a few KB each). To use designer-made
// animations instead, drop a Lottie JSON with the same file name into assets/lottie/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'lottie');
const FR = 60;
const SIZE = 200;
const C = [100, 100];

// ---------- colours (readable on light and dark backgrounds) ----------
const hex = (h, a = 1) => [1, 3, 5].map((i) => +(parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).concat(a);
const COL = {
  green: '#22C55E',
  deep: '#15803D',
  orange: '#F97316',
  yellow: '#FACC15',
  blue: '#0EA5E9',
  pink: '#EC4899',
  red: '#EF4444',
  plate: '#E2E8F0',
  rim: '#94A3B8',
  white: '#FFFFFF',
  ink: '#334155',
};

// ---------- value helpers ----------
const st = (k) => ({ a: 0, k });
const arr = (v) => (Array.isArray(v) ? v : [v]);
const EASE = { i: { x: [0.42], y: [1] }, o: { x: [0.58], y: [0] } };
const IN = { i: { x: [0.7], y: [1] }, o: { x: [0.4], y: [0] } };
/** Keyframes: [[frame, value], ...]; optional per-segment ease. */
const kf = (frames, ease = EASE) => ({
  a: 1,
  k: frames.map(([t, v, e], i) => (i < frames.length - 1 ? { t, s: arr(v), ...(e ?? ease) } : { t, s: arr(v) })),
});
const val = (v) => (v && typeof v === 'object' && 'a' in v ? v : st(v));

// ---------- shapes (absolute canvas coordinates) ----------
const tr = () => ({ ty: 'tr', p: st([0, 0]), a: st([0, 0]), s: st([100, 100]), r: st(0), o: st(100), sk: st(0), sa: st(0) });
const fill = (color, opacity = 100) => ({ ty: 'fl', c: st(hex(color)), o: val(opacity), r: 1 });
const stroke = (color, w, opacity = 100) => ({ ty: 'st', c: st(hex(color)), o: val(opacity), w: st(w), lc: 2, lj: 2, ml: 4 });
const group = (items, nm = 'g') => ({ ty: 'gr', nm, it: [...items, tr()] });
const ellipse = (cx, cy, w, h = w) => ({ ty: 'el', d: 1, p: st([cx, cy]), s: w && w.a === 1 ? w : st([w, h]) });
const rect = (cx, cy, w, h, r = 0) => ({ ty: 'rc', d: 1, p: st([cx, cy]), s: st([w, h]), r: st(r) });
/** Path from points; each point is [x, y] or [x, y, inTangent, outTangent] (tangents relative). */
const path = (pts, closed = false) => ({
  ty: 'sh',
  ks: st({
    c: closed,
    v: pts.map((p) => [p[0], p[1]]),
    i: pts.map((p) => p[2] ?? [0, 0]),
    o: pts.map((p) => p[3] ?? [0, 0]),
  }),
});
const trim = (s, e, o = 0) => ({ ty: 'tm', s: val(s), e: val(e), o: val(o), m: 1 });

// ---------- layers ----------
let index = 0;
/**
 * A shape layer. `pivot` is the point it scales/rotates around.
 * pos/scale/rot/opacity may be static values or kf(...) animations; pos is an offset from the pivot.
 */
function layer(nm, shapes, { pivot = C, pos = [0, 0], scale = 100, rot = 0, opacity = 100, ip = 0, op } = {}) {
  const posVal =
    pos && pos.a === 1
      ? { a: 1, k: pos.k.map((f) => ({ ...f, s: [pivot[0] + f.s[0], pivot[1] + f.s[1], 0] })) }
      : st([pivot[0] + pos[0], pivot[1] + pos[1], 0]);
  const scaleVal = scale && scale.a === 1 ? { a: 1, k: scale.k.map((f) => ({ ...f, s: f.s.length === 1 ? [f.s[0], f.s[0], 100] : [...f.s, 100] })) } : st(Array.isArray(scale) ? [...scale, 100] : [scale, scale, 100]);
  return {
    ddd: 0,
    ind: ++index,
    ty: 4,
    nm,
    sr: 1,
    ks: { o: val(opacity), r: val(rot), p: posVal, a: st([pivot[0], pivot[1], 0]), s: scaleVal },
    ao: 0,
    // Inside a layer Lottie draws the first shape on top; callers list shapes back-to-front.
    shapes: [...shapes].reverse(),
    ip,
    op: op ?? 9999,
    st: 0,
    bm: 0,
  };
}

function comp(name, op, layers) {
  index = 0;
  // Lottie draws the first layer on top, so callers list layers back-to-front and we reverse.
  const ls = layers.reverse().map((l, i) => ({ ...l, ind: i + 1, op: Math.min(l.op, op) }));
  return { v: '5.7.4', fr: FR, ip: 0, op, w: SIZE, h: SIZE, nm: name, ddd: 0, assets: [], layers: ls };
}

/** Soft breathing circle behind every illustration. */
const blob = (L, color = COL.green) =>
  layer('blob', [group([ellipse(100, 100, 160), fill(color, 16)])], { scale: kf([[0, 100], [L / 2, 106], [L, 100]]) });

const loop = (L, a, b) => kf([[0, a], [L / 2, b], [L, a]]);

// ---------- illustrations ----------
const ART = {};

ART.name = () => {
  const L = 120;
  const dots = [78, 100, 122].map((x, i) =>
    layer(`dot${i}`, [group([ellipse(x, 90, 12), fill(COL.white)])], {
      pivot: [x, 90],
      pos: kf([[0, [0, 0]], [12 + i * 10, [0, -8]], [30 + i * 10, [0, 0]], [L, [0, 0]]]),
    }),
  );
  return comp('name', L, [
    blob(L),
    layer('bubble', [group([rect(100, 90, 110, 70, 24), fill(COL.green)]), group([path([[78, 120], [70, 142], [98, 122]], true), fill(COL.green)])], {
      rot: loop(L, -3, 3),
      pivot: [100, 120],
    }),
    ...dots,
  ]);
};

ART.sex = () => {
  const L = 140;
  const person = (x, color, phase) =>
    layer(`person${x}`, [group([ellipse(x, 72, 30), fill(color)]), group([rect(x, 122, 44, 62, 20), fill(color)])], {
      pivot: [x, 152],
      rot: kf([[0, phase], [L / 2, -phase], [L, phase]]),
    });
  return comp('sex', L, [blob(L), person(72, COL.blue, 5), person(128, COL.pink, -5)]);
};

ART.age = () => {
  const L = 90;
  return comp('age', L, [
    blob(L, COL.orange),
    layer('cake', [group([rect(100, 128, 100, 48, 10), fill(COL.orange)]), group([rect(100, 106, 100, 12, 6), fill(COL.pink)])]),
    layer('candle', [group([rect(100, 84, 9, 30, 3), fill(COL.blue)])]),
    layer('flame', [group([ellipse(100, 60, 12, 20), fill(COL.yellow)])], {
      pivot: [100, 68],
      scale: kf([[0, [100, 100]], [15, [85, 112]], [30, [105, 92]], [45, [90, 108]], [60, [100, 100]], [L, [100, 100]]]),
      rot: kf([[0, -6], [30, 6], [60, -6], [L, -6]]),
    }),
  ]);
};

ART.height = () => {
  const L = 150;
  const ticks = Array.from({ length: 8 }, (_, i) => 44 + i * 16).map((y, i) => group([path([[70, y], [i % 2 ? 80 : 86, y]]), stroke(COL.ink, 3)]));
  return comp('height', L, [
    blob(L, COL.yellow),
    layer('ruler', [group([rect(80, 100, 36, 136, 8), fill(COL.yellow)]), ...ticks]),
    layer('marker', [group([path([[104, 100], [120, 90], [120, 110]], true), fill(COL.green)]), group([path([[120, 100], [146, 100]]), stroke(COL.green, 6)])], {
      pos: kf([[0, [0, 45]], [L / 2, [0, -45]], [L, [0, 45]]]),
    }),
  ]);
};

ART.weight = () => {
  const L = 120;
  return comp('weight', L, [
    blob(L),
    layer('scale', [group([rect(100, 118, 124, 92, 26), fill(COL.green)]), group([ellipse(100, 108, 62), fill(COL.white)])]),
    layer('needle', [group([path([[100, 108], [100, 84]]), stroke(COL.ink, 5)]), group([ellipse(100, 108, 10), fill(COL.ink)])], {
      pivot: [100, 108],
      rot: kf([[0, -50], [30, 35], [50, 15], [70, 25], [L, -50]]),
    }),
  ]);
};

ART.activity = () => {
  const L = 70;
  return comp('activity', L, [
    blob(L, COL.orange),
    layer('shadow', [group([ellipse(100, 160, 56, 12), fill(COL.ink, 25)])], {
      pivot: [100, 160],
      scale: kf([[0, [60, 60]], [32, [110, 110], IN], [40, [110, 110]], [L, [60, 60]]]),
    }),
    layer('ball', [group([ellipse(100, 100, 44), fill(COL.orange)]), group([path([[78, 100], [122, 100]]), stroke(COL.white, 4)])], {
      pivot: [100, 122],
      pos: kf([[0, [0, -70]], [32, [0, 16], IN], [40, [0, 16]], [L, [0, -70]]]),
      scale: kf([[0, [100, 100]], [30, [92, 108]], [34, [120, 80]], [40, [100, 100]], [L, [100, 100]]]),
    }),
  ]);
};

ART.country = () => {
  const L = 160;
  const meridian = (delay) =>
    group([ellipse(100, 104, kf([[0 + delay, [100, 104]], [L / 2 + delay, [0, 104]], [L + delay, [100, 104]]])), stroke(COL.white, 3, 70)]);
  return comp('country', L, [
    blob(L, COL.blue),
    layer('globe', [group([ellipse(100, 104, 104), fill(COL.blue)]), group([path([[48, 104], [152, 104]]), stroke(COL.white, 3, 70)]), meridian(0)]),
    layer('pin', [group([path([[100, 74], [88, 50], [112, 50]], true), fill(COL.orange)]), group([ellipse(100, 46, 30), fill(COL.orange)]), group([ellipse(100, 46, 11), fill(COL.white)])], {
      pivot: [100, 74],
      pos: kf([[0, [0, -6]], [L / 2, [0, 4]], [L, [0, -6]]]),
    }),
  ]);
};

ART.body = () => {
  const L = 150;
  return comp('body', L, [
    blob(L),
    layer('figure', [group([ellipse(100, 58, 36), fill(COL.green)]), group([rect(100, 124, 64, 86, 30), fill(COL.green)])], {
      pivot: [100, 168],
      scale: loop(L, [100, 100], [104, 101]),
    }),
    layer('tape', [group([ellipse(100, 122, 86, 26), stroke(COL.orange, 5)])], { pivot: [100, 122], scale: loop(L, [100, 100], [106, 104]) }),
  ]);
};

ART.goal = () => {
  const L = 150;
  return comp('goal', L, [
    blob(L, COL.red),
    layer('target', [
      group([ellipse(96, 106, 120), fill(COL.red)]),
      group([ellipse(96, 106, 88), fill(COL.white)]),
      group([ellipse(96, 106, 56), fill(COL.red)]),
      group([ellipse(96, 106, 24), fill(COL.white)]),
    ], {
      pivot: [96, 106],
      scale: kf([[0, [100, 100]], [28, [100, 100]], [34, [94, 94]], [46, [102, 102]], [56, [100, 100]], [L, [100, 100]]]),
    }),
    layer('arrow', [group([path([[96, 106], [150, 52]]), stroke(COL.ink, 6)]), group([path([[146, 44], [162, 40], [158, 56]], true), fill(COL.orange)])], {
      pivot: [96, 106],
      pos: kf([[0, [60, -60]], [28, [0, 0], IN], [L - 20, [0, 0]], [L, [60, -60]]]),
      opacity: kf([[0, 0], [10, 100], [L - 25, 100], [L - 10, 0], [L, 0]]),
    }),
  ]);
};

ART.diet = () => {
  const L = 140;
  return comp('diet', L, [
    blob(L),
    layer('apple', [group([ellipse(124, 122, 64, 60), fill(COL.red)]), group([path([[124, 92], [128, 78]]), stroke(COL.ink, 4)])], {
      pivot: [124, 152],
      scale: loop(L, [100, 100], [104, 97]),
    }),
    layer('leaf', [group([ellipse(76, 92, 46, 92), fill(COL.green)]), group([path([[76, 136], [76, 54]]), stroke(COL.deep, 3)])], {
      pivot: [76, 138],
      rot: kf([[0, -18], [L / 2, -4], [L, -18]]),
    }),
  ]);
};

ART.pace = () => {
  const L = 150;
  const arc = (color, s, e) => group([ellipse(100, 120, 120), trim(s, e, -90), stroke(color, 16)]);
  return comp('pace', L, [
    blob(L, COL.yellow),
    layer('gauge', [arc(COL.green, 0, 16.4), arc(COL.yellow, 16.8, 33.1), arc(COL.orange, 33.5, 50)]),
    layer('needle', [group([path([[100, 120], [100, 74]]), stroke(COL.ink, 5)]), group([ellipse(100, 120, 14), fill(COL.ink)])], {
      pivot: [100, 120],
      rot: kf([[0, -70], [50, 10], [64, -6], [76, 0], [L - 20, 0], [L, -70]]),
    }),
  ]);
};

ART.empty = () => {
  const L = 150;
  const sparkle = (x, y, delay) =>
    layer(`sparkle${x}`, [group([path([[x, y - 8], [x + 2, y - 2], [x + 8, y], [x + 2, y + 2], [x, y + 8], [x - 2, y + 2], [x - 8, y], [x - 2, y - 2]], true), fill(COL.yellow)])], {
      pivot: [x, y],
      scale: kf([[0, 0], [delay, 0], [delay + 20, 110], [delay + 40, 0], [L, 0]]),
    });
  return comp('empty', L, [
    blob(L),
    layer('plate', [group([ellipse(100, 104, 124), fill(COL.plate)]), group([ellipse(100, 104, 88), stroke(COL.rim, 3)])], {
      pos: loop(L, [0, 0], [0, -5]),
    }),
    layer('fork', [group([rect(34, 112, 7, 66, 3), fill(COL.rim)]), group([path([[28, 62], [28, 82], [40, 82], [40, 62]]), stroke(COL.rim, 4)]), group([path([[34, 62], [34, 82]]), stroke(COL.rim, 4)])], {
      pivot: [34, 145],
      rot: loop(L, 0, -6),
    }),
    layer('knife', [group([rect(166, 112, 8, 66, 3), fill(COL.rim)]), group([rect(168, 72, 12, 34, 6), fill(COL.rim)])], { pivot: [166, 145], rot: loop(L, 0, 6) }),
    sparkle(140, 52, 10),
    sparkle(58, 44, 50),
    sparkle(150, 150, 90),
  ]);
};

ART.success = () => {
  const L = 70; // plays once
  return comp('success', L, [
    layer('burst', [group([ellipse(100, 100, 120), stroke(COL.green, 6)])], {
      scale: kf([[0, 80], [10, 80], [40, 160]]),
      opacity: kf([[0, 0], [10, 80], [40, 0]]),
    }),
    layer('circle', [group([ellipse(100, 100, 120), fill(COL.green)])], { scale: kf([[0, 0], [16, 112], [26, 100]]) }),
    layer('check', [group([path([[70, 102], [92, 124], [132, 80]]), trim(0, kf([[14, 0], [40, 100]])), stroke(COL.white, 12)])]),
  ]);
};

ART.loading = () => {
  const L = 120;
  const steam = (x, delay) =>
    layer(`steam${x}`, [group([path([[x, 70], [x + 6, 58], [x, 46], [x + 6, 34]]), stroke(COL.rim, 5)])], {
      pivot: [x, 70],
      pos: kf([[0, [0, 10]], [delay, [0, 10]], [delay + 60, [0, -14]], [L, [0, -14]]]),
      opacity: kf([[0, 0], [delay, 0], [delay + 20, 90], [delay + 60, 0], [L, 0]]),
    });
  return comp('loading', L, [
    blob(L),
    steam(82, 0),
    steam(100, 25),
    steam(118, 50),
    layer('bowl', [group([path([[44, 100, [0, 0], [0, 74]], [156, 100, [0, 74], [0, 0]]], true), fill(COL.green)]), group([rect(100, 100, 128, 12, 6), fill(COL.deep)])], {
      pivot: [100, 140],
      rot: loop(L, -3, 3),
    }),
  ]);
};

mkdirSync(OUT, { recursive: true });
for (const [name, build] of Object.entries(ART)) {
  const json = JSON.stringify(build());
  writeFileSync(join(OUT, `${name}.json`), json);
  console.log(`${name}.json  ${(json.length / 1024).toFixed(1)} KB`);
}
