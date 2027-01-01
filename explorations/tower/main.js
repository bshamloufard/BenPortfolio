import { getGL, program, draw, themeState, clock } from '../kit/gl.js';
import { giant, shoulder, dist, ARM } from './giant.js';
import frag from './room.glsl';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);
const root = document.documentElement;
const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const h1 = stage.querySelector('h1');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (rate, dt) => 1 - Math.exp(-rate * dt), soft = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };

let time, W = 0, H = 0;
const theme = themeState(() => { if (W) { rooms.forEach((r) => { r.wait = r.b * .3; }); if (still) live(time.t, 0); time.wake(); show(); } });
if (q.has('look')) theme.set(q.get('look'));
stage.querySelector('.look').addEventListener('click', () => theme.toggle());

const gl = getGL(canvas);
if (!gl) { root.dataset.ready = '1'; throw new Error('no WebGL2: the page stays as it is, words on paper'); }
const main = program(gl, frag, undefined, 'room');
// day:   paper, shaded cloud, sky, high sky, dark room, shirt, shirt, desk and plant, pane edge
// night: wall, glass, cloud in the glass, lamp light, bulb, far from the lamp, television, whoever is in the way
const INK = {
  light: ['#f6f7f5', '#c3dcf2', '#62b0ff', '#2f86f6', '#0e1116', '#ff5a1e', '#ffc42e', '#2b3a52', '#dfe6ea', '#0e1116'],
  dark: ['#090b10', '#10131c', '#182036', '#ffb52e', '#fff2cc', '#d9601a', '#4a78ff', '#090b10', '#c9d3ea', '#090b10'],
};
const pal = (q.get('pal') || '').split(',').filter(Boolean).map((c) => '#' + c);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// ---------------------------------------------------------------- the building, in pixels of the drawing

let CW, CH, wide, px, w, h, cols, rows, rooms = [], data, boxes, tex = gl.createTexture(), me;
const roll = (x, y, k) => { let v = x + 32768 + (y + 32768) * 65537 + k * 7919 >>> 0; v = Math.imul(v ^ (v >>> 16), 2146121005) >>> 0; v = Math.imul(v ^ (v >>> 15), 2221713035) >>> 0; return ((v ^ (v >>> 16)) >>> 8) / 16777216; };
function move(r, x, y) { Object.assign(r, { x, y, a: roll(x, y, 1), b: roll(x, y, 2), c: roll(x, y, 3), d: roll(x, y, 4), L: 0, wait: 0, at: 1, go: 1 }); r.home = r.a < num('home', .045) ? .45 + .4 * r.b : 0; r.L = r.home; r.at = r.go = Math.floor(r.c * (CW - 7)) - 1; }
function fit() {
  const r = stage.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 3), k = Math.max(1, Math.round(num('px', r.width >= 700 ? 1.5 : 1) * dpr));
  W = r.width; H = r.height; wide = W >= 700; px = k / dpr; [CW, CH] = wide ? [12, 16] : [10, 14]; w = Math.ceil(W / px); h = Math.ceil(H / px);
  canvas.width = w; canvas.height = h; canvas.style.width = w * px + 'px'; canvas.style.height = h * px + 'px';
  const range = document.createRange();
  // where the words are, nobody moves in: on a phone the head and the foot of the page, on a wide screen each block by itself
  const rect = (els) => { let b = [1e4, 1e4, -1e4, -1e4]; for (const e of [].concat(els)) { range.selectNodeContents(e); const c = e.matches('ul, svg') ? e.getBoundingClientRect() : range.getBoundingClientRect(), t = e.matches('h1') ? c.height * .1 : 0; b = [Math.min(b[0], c.left - r.left), Math.min(b[1], c.top - r.top + t), Math.max(b[2], c.right - r.left), Math.max(b[3], c.bottom - r.top - t)]; } return b; };
  const $ = (q) => stage.querySelector(q), lists = [...stage.querySelectorAll('nav ul')], blocks = wide ? [h1, $('.line'), ...lists, $('.look svg')].map(rect) : [[0, 0, W, rect(h1)[3]], rect(lists)];
  boxes = blocks.map(([x0, y0, x1, y1]) => { if (x0 < 40) x0 = -80; if (W - x1 < 40) x1 = W + 80; if (y0 < 40) y0 = -80; if (H - y1 < 40) y1 = H + 80; return [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2].map((v) => v / px); });
  while (boxes.length < 6) boxes.push(boxes[0]);
  cols = Math.ceil(w / CW) + 2; rows = Math.ceil(h / CH); rooms = [];
  const top = num('gt', wide ? .03 * h : h1.getBoundingClientRect().bottom / px + 30), foot = num('gb', wide ? h * .985 : nav.getBoundingClientRect().top / px - 22), x = w * num('gx', wide ? .75 : .52);
  me = { h: foot - top, foot, home: x, x, v: 0, cam: 0, drift: 0, dir: 1, face: 1, run: 0, rest: 0, p: num('phase', .1), bend: 0, duck: 0, want: 0, reach: [0, 0], cheer: [], last: -9, side: 1 };
  // on a wide screen the name hangs in the way like a low beam, so it has to stoop, and the links are as far left as it goes
  if (wide) { const n = rect(h1); me.beam = n[2] / px; me.low = clamp((1 - (foot - n[3] / px - 12) / me.h) / .3); me.min = rect(lists)[2] / px + .14 * me.h; }
  for (let y = 0; y < rows; y++) for (let c = 0; c < cols; c++) { const o = {}; move(o, c, y); rooms.push(o); }
  data = new Uint8Array(cols * rows * 4);
  gl.bindTexture(gl.TEXTURE_2D, tex); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
}
const nav = stage.querySelector('nav');
const away = (x, y) => boxes.reduce((d, b) => Math.min(d, Math.hypot(Math.max(0, Math.abs(x - b[0]) - b[2]), Math.max(0, Math.abs(y - b[1]) - b[3]))), 1e4);

// ---------------------------------------------------------------- the finger

const hand = { on: false, hover: false, x: 0, y: 0, seen: -9 };
const at = (e) => { const r = stage.getBoundingClientRect(); hand.x = (e.clientX - r.left) / px; hand.y = (e.clientY - r.top) / px; hand.seen = time.t; time.wake(); };
stage.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; hand.on = true; at(e); stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', (e) => { if (hand.on) at(e); else if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) { at(e); hand.hover = away(hand.x, hand.y) > 14; } });
for (const n of ['pointerup', 'pointercancel']) stage.addEventListener(n, () => { hand.on = false; });
stage.addEventListener('pointerleave', () => { hand.hover = false; });

// ---------------------------------------------------------------- one frame

function live(t, dt) {
  const night = theme.now === 'dark', called = hand.on || (hand.hover && t - hand.seen < 3), G = me.h;
  // it stands where its hand can just touch the finger, comes at a walk or a run, and goes its way when nobody calls
  let goal = me.home, duck = wide ? soft(.14, .05, (me.x - me.beam) / G) : 0; const high = (me.foot - hand.y) / G, bend = called ? clamp((.5 - high) / .38) : 0;
  if (called) {
    // it may stand on either side of the finger, upright and in full view; where neither works it has to stoop under the name
    const off = (duck) => { const s = shoulder(bend, duck), dy = -s[1] - high; return (s[0] + Math.sqrt(Math.max(.0036, (ARM * .9) ** 2 - dy * dy))) * G; };
    const o = off(0), spot = (side) => clamp(hand.x - side * o, wide ? me.beam + .15 * G : .1 * w, .93 * w), fine = (side) => { const d = (hand.x - spot(side)) * side; return d > .14 * G && d < o + 1; };
    const middle = wide ? me.x : w / 2; if (Math.abs(hand.x - middle) > .12 * G) me.side = Math.sign(hand.x - middle);   // a phone is narrow: take the side with more room
    if (!fine(me.side) && fine(-me.side)) me.side = -me.side;
    goal = spot(me.side); if (wide && !fine(me.side)) { me.side = -1; duck = 1; goal = Math.max(me.min, hand.x + off(me.low)); }
  }
  me.duck += (duck * (me.low || 0) - me.duck) * ease(8, dt);
  const gap = goal - me.x, top = (called ? 1.15 : .22) * G, want = clamp(gap * 3.2, -top, top);
  me.v += (want - me.v) * ease(called ? 6 : 2.2, dt); me.drift += ((called ? 0 : num('walk', .19) * G) - me.drift) * ease(called ? 5 : 1.6, dt); me.x += me.v * dt; me.cam += me.drift * dt;
  const going = (me.v + me.drift) / G, speed = Math.abs(going); if (called && Math.abs(gap) < .6 * G) me.dir = me.side; else if (speed > .05) me.dir = Math.sign(going);   // the last steps it may take backwards
  me.face += (me.dir - me.face) * ease(13, dt); me.run += (soft(.42, .95, speed) - me.run) * ease(6, dt); me.rest += (1 - soft(.02, .13, speed) - me.rest) * ease(9, dt);
  me.p = (me.p + 1 + dt * speed * (going * me.face < 0 ? -1 : 1) / (.789 + .72 * me.run - .09 * me.run * me.run)) % 1;                       // the planted foot stays where it is on the building
  me.bend += (bend * me.rest - me.bend) * ease(7, dt);
  me.want += ((called && Math.abs(gap) < .5 * G ? 1 : 0) - me.want) * ease(8, dt);
  const turn = (Math.sign(me.face) || 1) * Math.max(Math.abs(me.face), .35); if (called) me.reach = [(hand.x - me.x) / G * turn, -high];
  const b = giant({ p: me.p, run: me.run, rest: me.rest, t, bend: me.bend, duck: me.duck, reach: me.reach, want: me.want }), fat = wide ? 1.05 : 1.12, edge = CH * .5 / G;
  // fingertip to fingertip: a wave goes through the building, floor by floor, everybody gets up and sits down again
  const near = Math.hypot(b.hand[0] - me.reach[0], b.hand[1] - me.reach[1]) * G;
  if (called && me.want > .9 && near < 7 && t - me.last > 1.5 && (me.cheered !== hand.on || Math.hypot(hand.x - me.cx, hand.y - me.cy) > 90)) { me.last = t; me.cheered = hand.on; me.cx = hand.x; me.cy = hand.y; me.cheer.push([t, hand.x + me.cam, hand.y]); if (me.cheer.length > 3) me.cheer.shift(); }
  const first = Math.floor(me.cam / CW), glow = called ? (hand.on ? 30 : 20) : 0, pace = wide ? 520 : 430, thin = night ? 1 : .6;
  for (let y = 0; y < rows; y++) for (let c = 0; c < cols; c++) {
    const wx = first + c, i = y * cols + ((wx % cols) + cols) % cols, r = rooms[i]; if (r.x !== wx) move(r, wx, y);
    const X = (wx + .5) * CW - me.cam, Y = (y + .5) * CH, gx = (X - me.x) / G * turn, gy = (Y - me.foot) / G; const clear = away(X, Y); let to = (night ? r.home : r.a < num('strays', .015) ? 1 : 0) * (clear > 18 ? 1 : 0), up = false;
    if (Math.abs(gx) < .62 && gy > -1.2 && gy < .05) {
      const arm = dist(b.arm, gx, gy, fat), core = dist(b.core, gx, gy, fat), far = dist(b.far, gx, gy, fat), on = (d) => clamp(.5 - d / edge * .5);
      const body = Math.max(on(arm), on(core) * (arm > 0 ? .35 + .65 * soft(.4, 1.5, arm / edge) : 1), on(far) * (night ? .5 : 1)), clean = soft(1, 3.2, Math.min(arm, core, far) / edge);
      to = Math.max(to * clean, night ? body : soft(num('k0', .34), num('k1', .6), body));                  // a lamp can be dim, but by day a window is open or it is not
    }
    for (const [t0, cx, cy] of me.cheer) { const age = t - t0 - Math.hypot(X + me.cam - cx, Y - cy) / pace - r.b * .07; if (age > 0 && age < .7) { up = true; if (age < ((wide ? .1 : .07) + r.a * r.a * (wide ? .26 : .17)) * thin) to = 1; } }
    if (glow) { const d = Math.hypot(X - hand.x, Y - hand.y); if (d < glow) { to = 1; up = up || d < glow; } }
    to *= night ? soft(2, 12, clear) : clear > 7 ? 1 : 0;
    const boot = t - .05 - (r.a * .55 + .25 * (1 - Y / h)); if (!still && boot < 0) to = 0;                          // at first nobody is in
    if (r.wait > 0) { r.wait -= dt; to = 0; }
    const rate = (night ? (to > r.L ? 20 : 8) : 12) * (.6 + .8 * r.b); r.L = still ? to : r.L + clamp(to - r.L, -rate * dt, rate * dt);
    if (!still && Math.floor(t * .4 + r.c * 9) !== r.turn) { r.turn = Math.floor(t * .4 + r.c * 9); if (roll(r.x, r.y, r.turn) < .3) r.go = -1 + Math.floor(roll(r.y, r.x, r.turn) * (CW - 6)); }
    const dx = r.go - r.at; r.at += clamp(dx, -5 * dt, 5 * dt);
    const pose = up ? 2 : Math.abs(dx) > .4 ? 3 : r.d < .6 ? (Math.sin(t * (7 + 5 * r.c) + r.a * 60) > 0 ? 1 : 4) : 0;
    data[i * 4] = Math.round(r.L * 255); data[i * 4 + 1] = (pose << 5) | (Math.round(r.at) + 12); data[i * 4 + 2] = r.c < .07 ? 255 : 0; data[i * 4 + 3] = 255;
  }
}
function show() {
  const u = main.u; gl.useProgram(main.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.uniform1i(u.uRooms, 0);
  gl.uniform1i(u.uCam, Math.floor(me.cam)); gl.uniform1i(u.uN, cols); gl.uniform2i(u.uCell, CW, CH); gl.uniform1f(u.uH, h); gl.uniform1f(u.uNight, theme.now === 'dark' ? 1 : 0); gl.uniform1f(u.uT, time.t + num('sky', wide ? 350 : 466)); gl.uniform1f(u.uHush, num('hush', wide ? 34 : 30)); gl.uniform1f(u.uClear, num('cloud', wide ? .1 : .05)); gl.uniform1f(u.uPuff, wide ? w / 756 : 1);
  gl.uniform3f(u.uSun, w * num('sx', wide ? .27 : .2), h * num('sy', wide ? .6 : .5), num('sr', wide ? 32 : 25)); gl.uniform4fv(u.uBox, boxes.slice(0, 6).flat()); gl.uniform3fv(u.uPal, INK[theme.now].map((c, i) => pal[i] || c).flatMap(hex)); draw(gl, null, w, h);
}
time = clock((t, dt, last = true) => { live(t, dt); if (last) show(); });
document.fonts.ready.then(async () => {
  await Promise.all([document.fonts.load('400 40px Name'), document.fonts.load('500 17px Text')]);
  fit(); live(0, 0); show(); if (!still && !time.manual) time.wake();
  root.dataset.ready = '1';
});
let wait; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { fit(); live(time.t, 0); show(); }, 80); });
window.__lab = { step: (dt, n) => time.step(dt, n), hand, get me() { return me; }, touch(x, y) { Object.assign(hand, { on: true, x: x / px, y: y / px, seen: time.t }); }, leave() { hand.on = false; } };
