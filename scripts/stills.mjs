// Draws the site's still images with the site's own renderer: the link preview, the icons, and the ribbon on the
// plain page. Run it when the artwork changes, then commit the results. Normal builds need no browser.
//   npm run stills            everything
//   npm run stills -- card    only the ones named: card, icons, ribbon
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { script, written, pose, STRIPES, G } from '../public/app/poses.js';

const PORT = '4187';
const file = name => fileURLToPath(new URL(`../public/${name}`, import.meta.url));
const wanted = process.argv.slice(2);
const on = name => !wanted.length || wanted.includes(name);

// The monogram, in the same units as the lettering in public/app/poses.js: x-height 100, y up.
// The bowl is drawn first and the stem last, so the stem lies on top. It is dyed on both faces to read when small.
const MARK = 'M -20 60 C -14 112 20 138 56 138 C 100 138 130 108 130 64 C 130 22 100 -8 56 -8 C 10 -8 -20 24 -20 66 C -20 130 -20 200 -20 266';
const NIB = 218;
const WIDTH = 96;
const mark = (size, scale) => ({ path: MARK, nib: NIB, width: WIDTH, scale, x: size / 2 - 56 * scale, y: size / 2 + 129 * scale });

// Runs in the page. Returns a canvas with one length of ribbon on a transparent ground.
async function draw({ w, h, dpr = 1, theme = 'light', path, scale, x, y, width = 58, nib, both = 0, samples = 1000, threads = 220 }) {
  const [{ Silk, LIGHTING }, P] = await Promise.all([import('/app/silk.js'), import('/app/poses.js')]);
  const root = document.documentElement;
  root.dataset.theme = theme;
  const colour = name => {
    const n = parseInt(getComputedStyle(root).getPropertyValue(`--${name}`).trim().slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const part = name => colour(name).map(v => v / 255);
  const canvas = document.createElement('canvas');
  const silk = new Silk(canvas, { preserveDrawingBuffer: true });
  silk.theme = { back: part('back'), silk: part('silk'), ground: part('ground'), ...LIGHTING[theme] };
  silk.resize(w, h, dpr);
  const ribbon = silk.ribbon(P.threads(threads, 14), samples);
  ribbon.weave = [0, 0.4, 0, 0, both];
  P.written(ribbon.pose, samples, P.script(samples, path || P.LETTERS, { scale, x, y, W: w, width }), { width: width * scale, nib });
  P.occlude(ribbon.shade, samples, ribbon.pose, width * scale, {});
  const mean = [0, 0, 0];
  P.STRIPES.forEach(([name, share], g) => {
    const dye = colour(name);
    dye.forEach((v, c) => (mean[c] += v * share));
    for (let k = 0; k < samples; k++) ribbon.ink.set([...dye, 255], (g * samples + k) * 4);
  });
  for (let k = 0; k < samples; k++) ribbon.ink.set([...mean, 255], (P.G * samples + k) * 4);
  silk.render();
  return canvas;
}
// Halve it until it is the right size, so fine threads stay smooth.
function reduce(from, size, ground) {
  const paint = (image, n) => {
    const to = document.createElement('canvas'), pen = to.getContext('2d');
    to.width = to.height = n;
    pen.fillStyle = ground;
    pen.fillRect(0, 0, n, n);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, n, n);
    return to;
  };
  let at = paint(from, from.width);
  while (at.width > size) at = paint(at, Math.max(size, at.width / 2));
  return at.toDataURL('image/png');
}

// The same monogram as flat shapes, for browser tabs. It takes the dark theme's colours from the stylesheet.
async function vector() {
  const [, rules] = (await readFile(file('styles.css'), 'utf8')).match(/^:root\[data-theme=.?dark.?\] \{([^}]+)\}/m);
  const dye = Object.fromEntries([...rules.matchAll(/--(\w+): (#\w{6})/g)].map(([, name, value]) => [name, value]));
  const M = 400, size = 64, scale = 0.166, p = pose(M);
  const { path, nib, width, x, y } = mark(size, scale);
  written(p, M, script(M, path, { scale, x, y, W: size, width }), { width: width * scale, nib, sway: 0 });
  const edge = (g, k, side) => { const o = (g * M + k) * 4; return [p[o] + (p[o + 2] * side) / 2, p[o + 1] + (p[o + 3] * side) / 2]; };
  // Drop points that lie on the line between their neighbours.
  const thin = (line, far = 0.05) => {
    if (line.length < 3) return line;
    const [a, b] = [line[0], line.at(-1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let best = 0, at = 0;
    line.forEach(([px, py], i) => { const d = Math.abs((b[0] - a[0]) * (a[1] - py) - (a[0] - px) * (b[1] - a[1])) / l; if (d > best) { best = d; at = i; } });
    return best < far ? [a, b] : [...thin(line.slice(0, at + 1), far).slice(0, -1), ...thin(line.slice(at), far)];
  };
  // The ribbon shows its other face wherever the stroke runs along the nib: paint it in pieces, in order.
  const facing = k => { const [a, b] = [k, k + 1].map(n => edge(4, n, 0)), t = (nib * Math.PI) / 180; return Math.sign((b[0] - a[0]) * -Math.sin(t) - (b[1] - a[1]) * Math.cos(t)); };
  const cuts = [0];
  for (let k = 1; k < M - 1; k++) if (facing(k) && facing(k - 1) && facing(k) !== facing(k - 1)) cuts.push(k);
  cuts.push(M - 1);
  const band = (first, last, from, to) => {
    const ks = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const line = [...thin(ks.map(k => edge(first, k, -1))), ...thin(ks.map(k => edge(last, k, 1)).reverse())];
    return `M${line.map(q => q.map(v => +v.toFixed(1)).join(' ')).join('L')}z`;
  };
  const pieces = cuts.slice(0, -1).map((from, i) => {
    const to = cuts[i + 1], stripes = STRIPES.map(([name], g) => (name === 'silk' ? '' : `<path fill="${dye[name]}" d="${band(g, g, from, to)}"/>`)).join('');
    return `<path fill="${dye.silk}" d="${band(0, G - 1, from, to)}"/>${stripes}`;
  });
  const fold = `<linearGradient id="a" gradientUnits="userSpaceOnUse" x1="27" y1="0" x2="44" y2="0"><stop stop-color="${dye.ground}" stop-opacity=".55"/><stop offset="1" stop-color="${dye.ground}" stop-opacity="0"/></linearGradient>`;
  const last = pieces.pop(), behind = band(0, G - 1, 0, cuts.at(-2));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${fold}<rect width="64" height="64" rx="15" fill="${dye.ground}"/>${pieces.join('')}<path fill="url(#a)" d="${behind}"/>${last}</svg>\n`;
}

const server = spawn(process.execPath, ['scripts/serve.mjs'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
let browser;
try {
  await new Promise((ok, fail) => {
    server.stdout.once('data', ok);
    server.once('error', fail);
    server.once('exit', code => fail(new Error(`Server exited: ${code}`)));
  });
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  const blank = async (style = '', body = '') => {
    await page.goto(`http://127.0.0.1:${PORT}/robots.txt`);
    await page.setContent(`<!doctype html><html lang="en"><head><link rel="stylesheet" href="/styles.css"><style>body{overflow:hidden}${style}</style></head><body>${body}</body></html>`);
    await page.addScriptTag({ content: `window.draw = ${draw}; window.reduce = ${reduce};` });
    await page.evaluate(() => document.fonts.ready);
  };
  const save = async (name, data) => {
    await writeFile(file(name), data);
    console.log(`Saved public/${name} (${(data.length / 1024).toFixed(0)} KB)`);
  };
  const bytes = data => Buffer.from(data.split(',')[1], 'base64');

  if (on('ribbon')) {
    for (const theme of ['light', 'dark']) {
      await blank();
      const image = await page.evaluate(async o => (await draw(o)).toDataURL('image/webp', 0.62), { w: 1200, h: 570, dpr: 1.35, theme, scale: 1.1, x: 600 - 176 * 1.1, y: 360 });
      await save(`assets/ribbon-${theme}.webp`, bytes(image));
    }
  }
  if (on('card')) {
    await blank(
      'html,body{width:1200px;height:630px;background:var(--ground)}canvas{position:absolute;inset:0;width:1200px;height:630px}p{position:absolute;left:60px;bottom:50px;font-size:60px;font-weight:500;letter-spacing:-.034em;line-height:1.04;color:var(--ink)}',
      '<p>Ben Shamloufard</p>',
    );
    await page.evaluate(async o => { document.body.prepend(await draw(o)); }, { w: 1200, h: 630, dpr: 3, theme: 'dark', scale: 1.46, x: 452, y: 420, threads: 260 });
    await save('ben-preview-v2.png', await page.screenshot());
  }
  if (on('icons')) {
    const tab = await vector();
    await save('favicon.svg', tab);
    await blank('body{background:none}:root{background:none}svg{display:block;width:96px;height:96px}', tab);
    await page.setViewportSize({ width: 96, height: 96 });
    await save('favicon-96.png', await page.screenshot({ omitBackground: true }));
    // The system supplies its own rounded corners, so these run to the edge.
    for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
      await blank();
      const image = await page.evaluate(async ([o, size]) => { const art = await draw(o); return reduce(art, size, getComputedStyle(document.documentElement).getPropertyValue('--ground')); }, [{ w: 512, h: 512, dpr: 4, theme: 'dark', both: 1, threads: 320, ...mark(512, 1.16) }, size]);
      await save(name, bytes(image));
    }
  }
} finally {
  await browser?.close();
  server.kill();
}
