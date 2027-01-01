import { getGL, program, pair, target, bind, draw, themeState, clock } from '../kit/gl.js';
import * as S from './sim.js';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);
const root = document.documentElement;
const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still');

let time;
const theme = themeState(() => { if (state) show(); });
if (q.has('look')) theme.set(q.get('look'));
stage.querySelector('.look').addEventListener('click', () => theme.toggle());

const gl = getGL(canvas);
if (!gl) { root.dataset.ready = '1'; throw new Error('no WebGL2: the page stays as it is, words on paper'); }
const pSeed = program(gl, S.SEED, undefined, 'seed'), pStep = program(gl, S.STEP, undefined, 'step'), pShow = program(gl, S.SHOW, undefined, 'show'), pPage = program(gl, S.PAGE, undefined, 'page');

// light: paper, slope, shade, ink, river, water line, fresh rock.  dark: night, rock, lava, white hot, moonlit rock, -, -
const INK = {
  light: ['#f5f6f2', '#e3e8de', '#b4c1b1', '#15181a', '#1c43ff', '#1c43ff', '#ff4a12'],
  dark: ['#0c0d10', '#5b6470', '#ff7a1a', '#fff0b8', '#2a303c', '#0c0d10', '#fff0b8'],
};
const pal = (q.get('pal') || '').split(',').filter(Boolean).map((c) => '#' + c);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

let W, H, w, h, k, cell, wide, state, pic, age = 0;
function fit() {
  const r = stage.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 3);
  W = r.width; H = r.height; wide = W >= 700;
  k = Math.max(1, Math.round(num('cell', wide ? 2 : 1.67) * dpr)); cell = k / dpr;     // a whole number of device pixels, so every pixel is square
  w = Math.ceil(W / cell); h = Math.ceil(H / cell);
  canvas.width = w * k; canvas.height = h * k; canvas.style.width = w * cell + 'px'; canvas.style.height = h * cell + 'px';
  state?.free(); pic?.free();
  state = pair(gl, w, h, { internal: gl.RGBA32UI, format: gl.RGBA_INTEGER, type: gl.UNSIGNED_INT });
  pic = target(gl, w, h, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE });
  const boxes = [], range = document.createRange();
  for (const el of stage.querySelectorAll('h1 span, .line, nav, .look svg')) {
    let b; if (el.matches('h1 span, .line')) { range.selectNodeContents(el); b = range.getBoundingClientRect(); } else b = el.getBoundingClientRect();
    const big = el.closest('h1') ? .2 : 0;
    boxes.push([b.left - r.left, b.top - r.top + b.height * big, b.right - r.left, b.bottom - r.top - b.height * big * .8]);
  }
  if (!wide) { const t = boxes.find((_, i) => i === 0); t[1] = -40; t[2] = W; }
  for (const b of boxes) { if (b[0] < 48) b[0] = -400; if (b[1] < 24) b[1] = -400; if (b[2] > W - 24) b[2] = W + 400; if (b[3] > H - 48) b[3] = H + 400; }   // open sea past the edges
  gl.useProgram(pSeed.p); const u = pSeed.u;
  gl.uniform4fv(u.uBox, boxes.slice(0, 16).flat()); gl.uniform1i(u.uBoxes, Math.min(16, boxes.length));
  gl.uniform1f(u.uSeed, num('seed', 11.7)); gl.uniform1f(u.uCell, cell); gl.uniform2f(u.uSize, w, h); gl.uniform1f(u.uBig, num('big', wide ? 1.5 : 1));
  gl.uniform1f(u.uBend, num('bend', wide ? 26 : 16)); gl.uniform1f(u.uShore, num('shore', wide ? 26 : 14)); gl.uniform1f(u.uBay, num('bay', wide ? 80 : 40));
  const way = (wide ? [[1.04, .12], [.86, .3], [.68, .5], [.53, .74], [.44, .9]] : [[1.05, .36], [.72, .42], [.56, .54], [.36, .63], [.2, .8]]).flatMap(([x, y]) => [x * W, y * H]);
  gl.uniform2fv(u.uWay, way); gl.uniform1f(u.uValley, num('valley', 1));
  draw(gl, state.write.fbo, w, h); state.swap(); age = 0;
}

// ---------------------------------------------------------------- the finger raises the land

const hand = { on: false, x: 0, y: 0, tx: 0, ty: 0, lift: 0 };
const at = (e) => { const r = stage.getBoundingClientRect(); hand.tx = e.clientX - r.left; hand.ty = e.clientY - r.top; };
stage.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; at(e); hand.x = hand.tx; hand.y = hand.ty; hand.on = true; hand.lift = Math.max(hand.lift, .6); stage.setPointerCapture(e.pointerId); rested = 0; time.wake(); });
stage.addEventListener('pointermove', (e) => {
  if (hand.on) at(e);
  else if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) {                   // a mouse that only looks around carries the sun
    const r = stage.getBoundingClientRect(), x = (e.clientX - r.left) / W * 2 - 1, y = 1 - (e.clientY - r.top) / H * 2, m = Math.hypot(x, y) + 1e-3, g = Math.min(1.3, m * 1.25 + .2);
    aim[0] = x / m * g; aim[1] = y / m * g; aim[2] = 1.05; rested = 0; time.wake();
  }
});
for (const n of ['pointerup', 'pointercancel']) stage.addEventListener(n, () => { hand.on = false; });

function sim(n) {
  const u = pStep.u; gl.useProgram(pStep.p);
  gl.uniform1f(u.uK, num('k', .12)); gl.uniform1f(u.uM, num('m', .5)); gl.uniform1f(u.uDt, num('dt', .5)); gl.uniform1f(u.uDiff, num('diff', .12));
  gl.uniform4f(u.uFinger, hand.x / cell, h - hand.y / cell, num('reach', wide ? 60 : 40) / cell, hand.lift * num('push', 7));
  for (let i = 0; i < n; i++) { bind(gl, 0, state.read.tex, u.uState); draw(gl, state.write.fbo, w, h); state.swap(); }
  age += n;
}
let sea = 1, rested = 0, owed = 0; const sun = [-.7, .72, 1.05], aim = [-.7, .72, 1.05];
function show() {
  const u = pShow.u; gl.useProgram(pShow.p); bind(gl, 0, state.read.tex, u.uState);
  gl.uniform2f(u.uSize, w, h); gl.uniform3fv(u.uPal, INK[theme.now].map((c, i) => pal[i] || c).flatMap(hex)); gl.uniform1f(u.uNight, theme.now === 'dark' ? 1 : 0);
  const soft = wide && theme.now === 'light'; gl.uniform4f(u.uTone, num('steep', soft ? .3 : .5) / cell * 2, num('t0', soft ? .05 : .1), num('t1', soft ? .9 : .85), num('sh', .9));   // a big map by day wants more paper than ink
  gl.uniform3f(u.uRiver, num('r1', 90), num('r2', 900), num('r3', 1600));
  gl.uniform3f(u.uSun, ...sun); gl.uniform1f(u.uSea, sea); gl.uniform1f(u.uCell, cell);
    draw(gl, pic.fbo, w, h);
  gl.useProgram(pPage.p); bind(gl, 0, pic.tex, pPage.u.uPic); gl.uniform1f(pPage.u.uK2, k); draw(gl, null, canvas.width, canvas.height);
}
const HIGH = num('tide', 62);
time = clock((t, dt, last = true) => {
  const ease = 1 - Math.exp(-dt * 24); hand.x += (hand.tx - hand.x) * ease; hand.y += (hand.ty - hand.y) * ease;
  hand.lift += ((hand.on ? 1 : 0) - hand.lift) * (1 - Math.exp(-dt * (hand.on ? 12 : 5)));
  const rise = Math.max(0, 1 - t / 2.3); sea = rise > 0 ? HIGH * rise ** 1.9 : 0;        // the tide goes out while the land comes up
  const dawn = Math.max(0, 1 - t / 2.8) ** 2, turn = .8 - 1.5 * dawn;                     // and the morning goes by
  if (dawn > 0) { aim[0] = -Math.cos(turn); aim[1] = Math.sin(turn); aim[2] = 1.05 - .5 * dawn; }
  let drift = 0; for (let i = 0; i < 3; i++) { const d = (aim[i] - sun[i]) * (1 - Math.exp(-dt * 14)); sun[i] += d; drift += Math.abs(d); }
  owed = Math.min(12, owed + dt * 60 * (t < 2.6 ? num('fast', 9) : 4)); const n = Math.floor(owed + 1e-3); owed -= n; sim(n); if (last) show();   // as many years per second on every display
  rested = hand.lift < .01 && drift < 1e-4 ? rested + dt : 0; return t < 14 || rested < 9;   // the land has found its shape: stop
});
document.fonts.ready.then(async () => {
  await Promise.all([document.fonts.load('500 40px Name'), document.fonts.load('500 17px Text')]);
  fit();
  if (still) { sea = 0; for (let left = num('age', 700); left > 0; left -= 50) { sim(Math.min(50, left)); if (!time.manual) await new Promise(requestAnimationFrame); } show(); } else if (!time.manual) time.wake();
  root.dataset.ready = '1';
});
let wait; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { if (Math.abs(stage.clientWidth - W) > 1 || Math.abs(stage.clientHeight - H) > 120) { fit(); sim(600); show(); time.wake(); } }, 120); });
window.__lab = { q, stats() { const a = new Uint32Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, state.read.fbo); gl.readPixels(0, 0, w, h, gl.RGBA_INTEGER, gl.UNSIGNED_INT, a); const f = new Float32Array(a.buffer), hs = [], As = []; let pits = 0; for (let i = 0; i < w * h; i++) if (!(a[i * 4 + 2] & 1024)) { hs.push(f[i * 4]); As.push(f[i * 4 + 1]); if ((a[i * 4 + 2] & 15) > 7) pits++; } hs.sort((x, y) => x - y); As.sort((x, y) => x - y); const at = (v, p) => +v[Math.floor((v.length - 1) * p)].toFixed(2); return { cells: w * h, land: hs.length, pits, h: [.01, .25, .5, .75, .95, 1].map((p) => at(hs, p)), A: [.5, .9, .97, .99, 1].map((p) => at(As, p)) }; }, step: (dt, n) => time.step(dt, n), touch(x, y) { Object.assign(hand, { on: true, tx: x, ty: y }); if (hand.lift < .05) { hand.x = x; hand.y = y; hand.lift = .6; } }, leave() { hand.on = false; }, get age() { return age; } };
