// Run from a folder where @resvg/resvg-js is installed (it is not an app dependency):
//   npm i @resvg/resvg-js@2 && node scripts/build-app-icon.mjs assets
// Draws the NutriSnap logo (leaf inside a camera viewfinder) and renders every icon file the app needs.
// Usage: node make-logo.mjs <outDir> [preview]
import { Resvg } from '@resvg/resvg-js';
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2];
const previewOnly = process.argv[3] === 'preview';
fs.mkdirSync(out, { recursive: true });

const C = { g1: '#34D27B', g2: '#16A34A', g3: '#0F7A3A', white: '#FFFFFF', orange: '#FB923C', orangeDeep: '#F97316', ink: '#0B5A2B' };

const bg = `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${C.g1}"/>
      <stop offset="0.55" stop-color="${C.g2}"/>
      <stop offset="1" stop-color="${C.g3}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.3" cy="0.22" r="0.75">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <rect width="1024" height="1024" fill="url(#glow)"/>`;

/** The mark, drawn for a 1024 canvas centred on 512. `mono` draws everything in one colour. */
function mark({ mono = null, shadow = true } = {}) {
  const fg = mono ?? C.white;
  const vein = mono ? 'none' : C.g2;
  const accent = mono ?? C.orange;
  // Viewfinder corners: a 560 px square (232..792), rounded brackets.
  const a = 232, b = 792, L = 128;
  const corners = [
    `M ${a} ${a + L} V ${a + 36} Q ${a} ${a} ${a + 36} ${a} H ${a + L}`,
    `M ${b - L} ${a} H ${b - 36} Q ${b} ${a} ${b} ${a + 36} V ${a + L}`,
    `M ${b} ${b - L} V ${b - 36} Q ${b} ${b} ${b - 36} ${b} H ${b - L}`,
    `M ${a + L} ${b} H ${a + 36} Q ${a} ${b} ${a} ${b - 36} V ${b - L}`,
  ]
    .map((d) => `<path d="${d}" fill="none" stroke="${fg}" stroke-width="46" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join('');
  // Leaf: drawn upright and symmetric around (512, 512), then tilted 40° so the tip points to the top-right.
  const leafShape = `M 512 292 C 618 360 664 470 640 572 C 620 650 568 700 512 712 C 456 700 404 650 384 572 C 360 470 406 360 512 292 Z`;
  const veins = mono
    ? ''
    : `<path d="M 512 690 L 512 360" fill="none" stroke="${vein}" stroke-width="18" stroke-linecap="round"/>
       <path d="M 512 610 L 584 548 M 512 610 L 440 548 M 512 512 L 570 462 M 512 512 L 454 462" fill="none" stroke="${vein}" stroke-width="13" stroke-linecap="round"/>`;
  const stemPath = `<path d="M 512 704 Q 514 740 498 768" fill="none" stroke="${fg}" stroke-width="22" stroke-linecap="round"/>`;
  const leafGroup = `<g transform="rotate(40 512 512)"><path d="${leafShape}" fill="${fg}"/>${veins}${stemPath}</g>`;
  // Small orange "flash" dot, top-right inside the frame.
  const flash = `<circle cx="700" cy="300" r="30" fill="${accent}"/>`;
  const drop = shadow && !mono
    ? `<defs><filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="${C.ink}" flood-opacity="0.35"/></filter></defs>`
    : '';
  return `${drop}<g ${drop ? 'filter="url(#sh)"' : ''}>${corners}${leafGroup}${flash}</g>`;
}

const svg = (inner, size = 1024) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${inner}</svg>`;
/** Scale the mark around the centre (Android keeps only the middle ~66% of adaptive icons visible). */
const scaled = (inner, s) => `<g transform="translate(512 512) scale(${s}) translate(-512 -512)">${inner}</g>`;

function render(name, svgText, width) {
  const png = new Resvg(svgText, { fitTo: { mode: 'width', value: width } }).render().asPng();
  fs.writeFileSync(path.join(out, name), png);
  console.log('wrote', name, width + 'px');
}

render('icon.png', svg(bg + mark()), 1024);
if (!previewOnly) {
  // Android adaptive icon: plain background + transparent foreground scaled into the safe zone.
  render('android-icon-background.png', svg(bg), 512);
  render('android-icon-foreground.png', svg(scaled(mark(), 0.72)), 512);
  render('android-icon-monochrome.png', svg(scaled(mark({ mono: '#FFFFFF' }), 0.72)), 432);
  // Splash: the mark in brand green on the splash's own light/dark background (transparent PNG).
  render('splash-icon.png', svg(`<rect x="132" y="132" width="760" height="760" rx="190" fill="url(#bg)"/>` + bg.replace(/<rect width="1024"[^>]*\/>/g, '') + scaled(mark(), 0.74)), 1024);
  render('favicon.png', svg(bg + mark({ shadow: false })), 48);
}
