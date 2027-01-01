import { getGL, program, bind, draw, themeState, clock } from '../kit/gl.js';
import frag from './room.glsl';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);
const root = document.documentElement;
const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const h1 = stage.querySelector('h1');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still');

let time, W = 0, H = 0;
const theme = themeState(() => { if (W) { rooms.forEach((r) => { r.wait = Math.random() * .25; }); time.wake(); show(); } });
if (q.has('look')) theme.set(q.get('look'));
stage.querySelector('.look').addEventListener('click', () => theme.toggle());

const gl = getGL(canvas);
if (!gl) { root.dataset.ready = '1'; throw new Error('no WebGL2: the page stays as it is, words on paper'); }
const main = program(gl, frag, undefined, 'room');
// light: wall, shade, glass, awning, awning stripe, sky in the glass, people, plants
// dark: wall, dark glass, sill, lamp light, bulb, far from the lamp, television, -
const INK = {
  light: ['#f1f2ee', '#c9ccc6', '#131516', '#00a35a', '#f1f2ee', '#a9c9ee', '#f1f2ee', '#00a35a'],
  dark: ['#0b0d12', '#171b26', '#252b3a', '#ffbe3d', '#fff3cf', '#d8641a', '#4a78ff', '#0b0d12'],
};
const pal = (q.get('pal') || '').split(',').filter(Boolean).map((c) => '#' + c);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// ---------------------------------------------------------------- the building

const CW = 16, CH = 20;
let wide, k, px, cols, rows, ox, oy, rooms = [], data, tex = gl.createTexture(), me;
const dice = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5 | 0), ((s ^ (s >>> 13)) >>> 0) / 4294967296);
function fit() {
  const r = stage.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 3);
  W = r.width; H = r.height; wide = W >= 700; k = Math.max(1, Math.round(num('px', 1) * dpr)); px = k / dpr;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const sham = h1.children[1]; h1.style.fontSize = '100px';
  const size = wide ? Math.min(H * num('fs', .2), W * .13) : (100 * (W - 32)) / sham.getBoundingClientRect().width;
  h1.style.fontSize = Math.floor(size) + 'px'; h1.style.left = (wide ? 32 : 16) - size * .035 + 'px';
  const w = W / px, h = H / px; cols = Math.ceil(w / CW) + 1; rows = Math.ceil(h / CH) + 1;
  ox = Math.round((w % CW) / 2) - CW; oy = num('oy', wide ? 2 : 6) - CH;
  const range = document.createRange(), pad = wide ? 14 : 9, rnd = dice(77);
  const boxes = [...stage.querySelectorAll('h1 span, .line, nav ul, .look svg')].map((e) => { let b; if (e.matches('ul, svg')) b = e.getBoundingClientRect(); else { range.selectNodeContents(e); b = range.getBoundingClientRect(); } const t = e.matches('h1 span') ? b.height * .1 : 0; return [b.left - r.left - pad, b.top - r.top - pad + t, b.right - r.left + pad, b.bottom - r.top + pad - t]; });
  rooms = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const X = (ox + x * CW + 8) * px, Y = (oy + y * CH + 9.5) * px, a = rnd(), b = rnd(), c = rnd(), d = rnd();
    const wall = boxes.some((t) => X + 6 * px > t[0] && X - 6 * px < t[2] && Y + 8 * px > t[1] && Y - 8 * px < t[3]);
    rooms.push({ X, Y, a, b, c, d, wall, L: 0, home: a < .05 ? .35 + .3 * b : 0, wait: 0, x: 1.5, go: 1.5, pose: 0 });
  }
  data = new Uint8Array(cols * rows * 4);
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const top = wide ? H * num('gt', .03) : num('gt', 215), foot = wide ? H * num('gb', 1.0) : H - num('gb', 132);
  me = { h: foot - top, foot, home: W * num('gx', wide ? .74 : .5), x: still ? W * num('gx', wide ? .74 : .5) : -W * .12, v: 0, dir: 1, run: 0, p: num('phase', .02) };
}

// ---------------------------------------------------------------- one giant, and how it walks

const R = Math.PI / 180, bell = (x, m, s) => { let d = x - m; d -= Math.round(d); return Math.exp(-d * d / (2 * s * s)); };
const mix = (a, b, u) => a + (b - a) * u;
function body(p, run) {
  // joint angles over one stride, the way gait labs plot them; running is the same stride with more of everything
  const limbs = (p) => {
    const hip = (mix(8, 14, run) + mix(23, 40, run) * Math.cos(2 * Math.PI * p)) * R, knee = (4 + 15 * bell(p, .14, .06) + mix(58, 98, run) * bell(p, mix(.72, .68, run), .1)) * R;
    const foot = (16 * bell(p, 0, .05) - 58 * bell(p, .6, .085)) * R, K = [Math.sin(hip) * .245, Math.cos(hip) * .245], A = [K[0] + Math.sin(hip - knee) * .245, K[1] + Math.cos(hip - knee) * .245];
    return { K, A, T: [A[0] + Math.cos(foot) * .095, A[1] - Math.sin(foot) * .095 + .012], E: [A[0] - .025, A[1] + .015] };
  };
  const arms = (p) => { const s = (4 + mix(25, 46, run) * Math.cos(2 * Math.PI * p)) * R, e = (mix(20, 82, run) + mix(16, 20, run) * Math.cos(2 * Math.PI * (p - .05))) * R, E = [Math.sin(s) * .165, Math.cos(s) * .165]; return { E, H: [E[0] + Math.sin(s + e) * .15, E[1] + Math.cos(s + e) * .15] }; };
  const lean = mix(3, 11, run) * R, a = limbs(p), b = limbs(p + .5), low = Math.max(a.T[1], a.E[1], b.T[1], b.E[1]) + .026, hop = run * .035 * Math.abs(Math.sin(2 * Math.PI * p));
  const P = [0, -low - hop], N = [P[0] + Math.sin(lean) * .31, P[1] - Math.cos(lean) * .31], S = [P[0] + Math.sin(lean) * .275, P[1] - Math.cos(lean) * .275], C = [N[0] + .012, N[1] - .088];
  const add = (o, v) => [o[0] + v[0], o[1] + v[1]], m = arms(p + .5), n = arms(p);
  const leg = (l) => [[P, add(P, l.K), .064, .045], [add(P, l.K), add(P, l.A), .043, .028], [add(P, l.E), add(P, l.T), .028, .022]], arm = (l) => [[S, add(S, l.E), .036, .03], [add(S, l.E), add(S, l.H), .029, .025]];
  return { near: [...leg(a), ...arm(m), [P, S, .07, .085], [S, N, .06, .034], [C, [C[0] + .008, C[1] - .012], .062, .06]], far: [...leg(b), ...arm(n)] };
}
function dist(list, x, y) {
  let d = 9;
  for (const [a, b, r, s] of list) { const ux = b[0] - a[0], uy = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy + 1e-6))); d = Math.min(d, Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t) - (r + (s - r) * t) * num('fat', wide ? 1.08 : 1.16)); }
  return d;
}

// ---------------------------------------------------------------- the finger

const hand = { on: false, x: 0, y: 0, hover: false };
const at = (e) => { const r = stage.getBoundingClientRect(); hand.x = e.clientX - r.left; hand.y = e.clientY - r.top; time.wake(); };
stage.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; hand.on = true; at(e); stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', (e) => { if (hand.on) at(e); else if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) { hand.hover = true; at(e); } });
for (const n of ['pointerup', 'pointercancel']) stage.addEventListener(n, () => { hand.on = false; });
stage.addEventListener('pointerleave', () => { hand.hover = false; });

// ---------------------------------------------------------------- one frame

function live(t, dt) {
  const night = theme.now === 'dark', goal = hand.on ? hand.x : me.home, gap = goal - me.x, top = W * (wide ? .55 : .9), want = Math.max(-top, Math.min(top, gap * 2.6));
  me.v += (want - me.v) * (1 - Math.exp(-dt * 5)); me.x += me.v * dt;
  if (Math.abs(me.v) > 30) me.dir = Math.sign(me.v) || 1;
  const speed = Math.abs(me.v) / me.h; me.run += (Math.min(1, Math.max(0, (speed - .55) / .5)) - me.run) * (1 - Math.exp(-dt * 6));
  me.p = (me.p + dt * Math.max(num('pace', .8), speed * mix(1.05, .85, me.run))) % 1;
  const b = body(me.p, me.run), soft = CW * .55 / me.h, reach = hand.on ? (wide ? 70 : 46) : hand.hover ? 26 : 0;
  rooms.forEach((r, i) => {
    if (r.wall) { data[i * 4 + 3] = 0; return; }
    const x = (r.X - me.x) / me.h * me.dir, y = (r.Y - me.foot) / me.h; let to = r.home;
    if (Math.abs(x) < .42 && y > -1.06 && y < .04) { const n = Math.min(1, Math.max(0, .5 - dist(b.near, x, y) / soft * .5)), f = Math.min(1, Math.max(0, .5 - dist(b.far, x, y) / soft * .5)) * num('far', .55); to = Math.max(to, n, f); }
    const d = reach ? Math.hypot(r.X - hand.x, r.Y - hand.y) : 1e4; if (d < reach) to = 1;
    const boot = t - .1 - (night ? .9 * (1 - r.Y / H) + .35 * r.b : .75 * Math.hypot(r.X / W - .1, r.Y / H * .6) + .12 * r.b);
    if (!still && boot < 0) to = night ? 0 : 1;                                              // closed at first; then the building wakes up
    if (r.wait > 0) { r.wait -= dt; to = night ? 0 : 1; }
    const rate = night ? (to > r.L ? 16 : 7) : 9.5; r.L += Math.max(-rate * dt, Math.min(rate * dt, to - r.L)); if (still) r.L = to;
    // people walk about, sit down, and put their arms up when a finger comes by
    if (((t * .35 + r.c * 50) % 1) < dt * .35) r.go = -1 + Math.floor(r.d * 97 * (t + 1)) % 6;
    const dx = r.go - r.x; r.x += Math.max(-4 * dt, Math.min(4 * dt, dx)); r.pose = d < reach * 2.2 ? 2 : Math.abs(dx) > .6 ? 3 : r.b < .55 ? 1 : 0;
    data[i * 4] = Math.round(r.L * 255); data[i * 4 + 1] = (r.pose << 6) | (Math.round(r.x) + 8); data[i * 4 + 2] = r.c < .07 ? 255 : 0; data[i * 4 + 3] = 255;
  });
}
function show() {
  const u = main.u; gl.useProgram(main.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.uniform1i(u.uRooms, 0);
  gl.uniform2f(u.uOrigin, ox, oy); gl.uniform1f(u.uK, k); gl.uniform1f(u.uH, canvas.height); gl.uniform1f(u.uNight, theme.now === 'dark' ? 1 : 0); gl.uniform1f(u.uT, time.t);
  gl.uniform3fv(u.uPal, INK[theme.now].map((c, i) => pal[i] || c).flatMap(hex)); draw(gl, null, canvas.width, canvas.height);
}
time = clock((t, dt, last = true) => { live(t, dt); if (last) show(); });
document.fonts.ready.then(async () => {
  await Promise.all([document.fonts.load('400 40px Name'), document.fonts.load('500 17px Text')]);
  fit(); live(0, 0); show(); if (!still && !time.manual) time.wake();
  root.dataset.ready = '1';
});
let wait; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { fit(); me.x = me.home; live(time.t, 0); show(); }, 80); });
window.__lab = { step: (dt, n) => time.step(dt, n), hand, get me() { return me; }, touch(x, y) { Object.assign(hand, { on: true, x, y }); }, leave() { hand.on = false; } };
