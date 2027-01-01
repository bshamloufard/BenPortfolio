import { getGL, program, bind, draw, paintText, themeState, clock } from '../kit/gl.js';
import frag from './lamp.glsl';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);
const root = document.documentElement;
const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const h1 = stage.querySelector('h1');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still');

let time;
const theme = themeState(() => { if (W) show(); });
if (q.has('look')) theme.set(q.get('look'));
stage.querySelector('.look').addEventListener('click', () => theme.toggle());

const gl = getGL(canvas);
if (!gl) { root.dataset.ready = '1'; throw new Error('no WebGL2: the page stays as it is, words on paper'); }
const main = program(gl, frag, undefined, 'lamp');
const INK = {
  light: ['#14130f', '#ff4a1c', '#1c43ff', '#f4f1ea'],    // no lamp, first lamp only, second lamp only, both
  dark: ['#0b0b0c', '#1c43ff', '#ff4a1c', '#fff6e6'],
};
const pal = (q.get('pal') || '').split(',').filter(Boolean).map((c) => '#' + c);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

let plate = 100, mag = 3, W = 0, H = 0, dpr = 1, wide = false, maskScale = 1, boxes = [];
const mask = gl.createTexture();

function fit() {
  const r = stage.getBoundingClientRect();
  W = r.width; H = r.height; wide = W >= 700; dpr = Math.min(devicePixelRatio || 1, num('maxdpr', 3));
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const [ben, sham] = h1.children;
  h1.style.fontSize = '100px';
  const size = wide ? Math.min(H * num('fs', .2), W * .13) : (100 * (W - 32)) / sham.getBoundingClientRect().width;
  h1.style.fontSize = Math.floor(size) + 'px'; h1.style.left = (wide ? 32 : 16) - size * .035 + 'px';
  if (q.has('top')) h1.style.top = num('top', 78) + 'px';

  // the word that hangs in the light
  maskScale = Math.min(2, 2048 / Math.max(W, H));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(W * maskScale), height: Math.round(H * maskScale) });
  const ctx = c.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height); ctx.globalCompositeOperation = 'lighter';
  paintText(ctx, ben, r, maskScale, '#f00');
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mask);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  boxes = ['.line', 'nav ul', '.look svg', 'h1 span'].flatMap((s) => [...stage.querySelectorAll(s)]).map((e) => { const b = e.getBoundingClientRect(), t = e.matches('h1 span') ? b.height * .12 : 0; return [b.left - r.left, b.top - r.top + t, b.right - r.left, b.bottom - r.top - t]; });
  // Say where the shadow should fall and how big it should be; the lamps follow from that.
  const w = ben.getBoundingClientRect(), x = [w.left - r.left + w.width / 2, w.top - r.top + w.height / 2];
  const M = num('m', wide ? 4.4 : 3.35), fall = wide ? [num('sx', .66) * W, num('sy', .655) * H] : [num('sx', .5) * W, num('sy', .53) * H], gap = num('gap', wide ? .1 : .2) * W, drop = num('drop', wide ? .05 : .035) * H;
  const Z = num('z', wide ? 900 : 420) * (wide ? H / 860 : 1); plate = Z * (1 - 1 / M); mag = M;
  lamps.forEach((l, i) => {
    const k = i ? 1 : -1, S = [fall[0] + gap * k * .5, fall[1] + drop * k * .5];
    l.home = [0, 1].map((a) => (x[a] * M - S[a]) / (M - 1)); l.z = Z; l.r = num('r', wide ? 7.5 : 5) * (wide ? H / 860 : 1);
    if (!l.at) { l.at = still || q.has('calm') ? [...l.home] : [l.home[0] - k * W * (wide ? .2 : .34), l.home[1] - H * .05]; l.v = [0, 0]; l.on = still ? 1 : 0; }
  });
}

// ---------------------------------------------------------------- lamps are pendulums

const lamps = [{ hold: null, on: 1 }, { hold: null, on: 1 }];
const SWING = 2 * Math.PI / num('period', 2.3), DRAG = num('drag', 2.3);
function swing(l, dt) {
  for (let i = 0; i < 2; i++) {
    const k = l.hold ? 900 : SWING * SWING, c = l.hold ? 60 : DRAG, to = l.hold ? l.hold[i] : l.home[i];
    const n = 4; for (let j = 0; j < n; j++) { l.v[i] += ((to - l.at[i]) * k - l.v[i] * c) * dt / n; l.at[i] += l.v[i] * dt / n; }
  }
}
const touches = new Map();
stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('a,button')) return;
  const taken = [...touches.values()].map((t) => t.l), x = e.clientX / W, free = lamps.filter((l) => !taken.includes(l)); if (!free.length) return;
  // pull the shadow you touch: the one whose lamp is on the other side
  const l = free.length > 1 ? free[(x > .5) === (lamps[0].home[0] < lamps[1].home[0]) ? 0 : 1] : free[0];
  touches.set(e.pointerId, { l, x: e.clientX, y: e.clientY, ax: l.at[0], ay: l.at[1] }); l.hold = [...l.at]; stage.setPointerCapture(e.pointerId); time.wake();
});
stage.addEventListener('pointermove', (e) => {
  const t = touches.get(e.pointerId);
  if (t) { const g = 1 / (mag - 1); t.l.hold = [t.ax - (e.clientX - t.x) * g, t.ay - (e.clientY - t.y) * g]; time.wake(); }
  else if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) { nudge(e.clientX / W - .5, e.clientY / H - .5); }
});
const drop = (e) => { const t = touches.get(e.pointerId); if (t) { t.l.hold = null; touches.delete(e.pointerId); time.wake(); } };
stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);
const lean = [0, 0, 0, 0];                                                                       // a mouse that only looks around pushes the lamps a little
function nudge(x, y) { lean[0] = x; lean[1] = y; time.wake(); }

// ---------------------------------------------------------------- one frame

function show() {
  const u = main.u, [a, b] = lamps; gl.useProgram(main.p); bind(gl, 0, mask, u.uMask);
  gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uMaskScale, maskScale); gl.uniform1f(u.uPitch, num('pitch', wide ? 7.5 : 6.4)); gl.uniform1f(u.uPlate, plate); gl.uniform1f(u.uLeak, num('leak', .3));
  gl.uniform1f(u.uFall, num('fall', .5)); gl.uniform1f(u.uNight, theme.now === 'dark' ? 1 : 0);
  const dx = -lean[2] * W * .012, dy = -lean[3] * H * .012;
  gl.uniform4fv(u.uLamp, [a.at[0] + dx, a.at[1] + dy, a.z, a.r * a.on + .01, b.at[0] + dx * 1.7, b.at[1] + dy * 1.7, b.z, b.r * b.on + .01]);
  gl.uniform2f(u.uGain, num('g0', .8) * a.on, num('g1', .8) * b.on); gl.uniform2f(u.uTurn, num('a0', 45) * Math.PI / 180, num('a1', 45) * Math.PI / 180);
  gl.uniform4fv(u.uBox, boxes.flat()); gl.uniform2fv(u.uHush, boxes.flatMap((_, i) => (i < 3 ? [1, num('soft', wide ? 60 : 36)] : i < 4 ? [1, wide ? 9 : 22] : [theme.now === 'dark' ? .8 : .7, wide ? 22 : 14]))); gl.uniform1i(u.uBoxes, boxes.length);
  gl.uniform3fv(u.uPal, INK[theme.now].map((c, i) => pal[i] || c).flatMap(hex)); draw(gl, null, canvas.width, canvas.height);
}
time = clock((t, dt, last = true) => {
  let busy = t < 1;
  lamps.forEach((l, i) => {
    l.on = Math.min(1, Math.max(0, (t - .05 - i * .12) / .16));                            // click, click
    swing(l, dt); if (l.hold || Math.hypot(...l.v) > .4 || Math.hypot(l.at[0] - l.home[0], l.at[1] - l.home[1]) > .3) busy = true;
  });
  for (let i = 0; i < 2; i++) { const d = (lean[i] - lean[i + 2]) * (1 - Math.exp(-dt * 16)); lean[i + 2] += d; if (Math.abs(d) > 1e-4) busy = true; }
  if (last) show(); return busy;
});
document.fonts.ready.then(async () => {
  await Promise.all([document.fonts.load('400 40px Name'), document.fonts.load('500 17px Text')]);
  fit(); show(); if (!still && !time.manual) time.wake();
  root.dataset.ready = '1';
});
let wait; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { lamps.forEach((l) => (l.at = null)); fit(); show(); }, 80); });
window.__lab = { step: (dt, n) => time.step(dt, n), lamps };
