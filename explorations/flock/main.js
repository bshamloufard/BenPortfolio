import { getGL, program, bind, draw, paintText, themeState, clock } from '../kit/gl.js';
import * as S from './sim.js';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);
const root = document.documentElement;
const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const title = stage.querySelector('h1');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still');

let time;
const theme = themeState(() => { if (still) show(); time?.wake(); });
if (q.has('look')) theme.set(q.get('look'));
stage.querySelector('.look').addEventListener('click', () => theme.toggle());

const gl = getGL(canvas, { depth: true });
if (!gl) { root.dataset.ready = '1'; throw new Error('no WebGL2: the page stays as it is, words on paper'); }
gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
const pFly = program(gl, S.FLY, undefined, 'fly'), pDrop = program(gl, S.DROP_F, S.DROP_V, 'drop'), pBlur = program(gl, S.BLUR, undefined, 'blur'), pBird = program(gl, S.BIRD_F, S.BIRD_V, 'bird'), pMoon = program(gl, S.MOON, undefined, 'moon');

const INK = {
  light: { paper: '#ffb52b', ink: ['#0f0f0e', '#0f0f0e', '#d4580a', '#fff8e4'] },       // dusk: near, perched, far, frightened
  dark: { paper: '#07080b', ink: ['#fff3d0', '#6f8cff', '#2a47d8', '#ffa51c'], moon: ['#f8efd6', '#b9ae93'] },   // glint, lit, in the dark, frightened
};
const pal = (q.get('pal') || '').split(',').filter(Boolean).map((c) => '#' + c);
if (pal.length) { const l = INK[theme.now]; l.paper = pal[0]; l.ink = l.ink.map((c, i) => pal[i + 1] || c); root.style.setProperty('--paper', pal[0]); if (pal[5]) root.style.setProperty('--ink', pal[5]); }
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// ---------------------------------------------------------------- memory

function layers(w, h, internal, format, type, data = []) {
  const fbo = gl.createFramebuffer(), tex = [];
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  for (let i = 0; i < 2; i++) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data[i] || null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    tex.push(t);
  }
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  return { fbo, tex, w, h, free() { tex.forEach((t) => gl.deleteTexture(t)); gl.deleteFramebuffer(fbo); } };
}

let W, H, D, dpr, wide, row, N, grid, now, next, near, soft, perch, perches, boxes = [], quiet = [];
const tiles = [4, 4];

// Small seeded random numbers, so every take-off can be recorded twice.
const dice = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5 | 0), ((s ^ (s >>> 13)) >>> 0) / 4294967296);

function fit() {
  const r = stage.getBoundingClientRect();
  W = r.width; H = r.height; wide = W >= 700; D = Math.min(W, H) * num('deep', wide ? .55 : 1.1); dpr = Math.min(devicePixelRatio, 3);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  row = num('row', wide ? 384 : Math.round(Math.sqrt(W * H) * .277 / 8) * 8); N = row * row;
  const c = num('grid', wide ? 22 : 15);
  grid = [Math.ceil(W / c), Math.ceil(H / c), 16];
  [now, next, near, soft].forEach((t) => t?.free());

  const range = document.createRange(), around = (el) => { range.selectNodeContents(el); const b = range.getBoundingClientRect(); return [b.left - r.left - 4, b.top - r.top, b.right - r.left + 4, b.bottom - r.top]; };
  quiet = [...stage.querySelectorAll('.line, nav ul, .look')].map(around);
  const [ben, sham] = [...stage.querySelectorAll('h1 span')].map(around); boxes = [sham, ben, ...quiet];

  // Every bird starts inside the name; where the letters are big enough to be a roof, a few start on top of it.
  const mask = Object.assign(document.createElement('canvas'), { width: Math.ceil(W), height: Math.ceil(H) });
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  paintText(ctx, title, r, 1, '#000');
  const px = ctx.getImageData(0, 0, mask.width, mask.height).data, inside = [], edge = [], rnd = dice(20150 + num('seed', 7));
  for (let y = 1; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
    const a = px[(y * mask.width + x) * 4 + 3] > 127;
    if (a) inside.push(x, y);
    if (a && px[((y - 1) * mask.width + x) * 4 + 3] <= 127) edge.push([x, y]);
  }
  const seats = [], gap = wide ? 13 : 8;
  for (let i = edge.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [edge[i], edge[j]] = [edge[j], edge[i]]; }
  if (wide) for (const e of edge) { if (seats.length >= row) break; if (seats.every((s) => Math.hypot(s[0] - e[0], s[1] - e[1]) > gap * (1 + 1.6 * ((s[0] * 7 + s[1] * 13) % 5) / 4))) seats.push(e); }
  perches = Math.ceil(seats.length / row);
  const P = new Float32Array(N * 4), V = new Float32Array(N * 4), T = new Float32Array(row * Math.max(1, perches) * 4);
  for (let i = 0; i < N; i++) {
    const k = Math.floor(rnd() * inside.length / 2) * 2, x = inside[k], y = inside[k + 1];
    P.set([x, y, D * (.5 + (rnd() - .5) * .04), rnd() * 6.283], i * 4);
    V.set([0, 0, 0, -(.12 + .8 * (x / W) + .5 * rnd() * rnd())], i * 4);
  }
  seats.forEach((s, i) => { T.set([s[0], s[1], 1, 0], i * 4); P.set([s[0], s[1], D * .5], i * 4); V.set([0, 0, 0, 0], i * 4); });
  const bits = (a) => new Uint32Array(a.buffer);
  now = layers(row, row, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, [bits(P), bits(V)]);
  next = layers(row, row, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT);
  near = layers(grid[0] * 4, grid[1] * 4, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
  soft = layers(grid[0] * 4, grid[1] * 4, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
  if (perch) gl.deleteTexture(perch);
  perch = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, perch);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, row, Math.max(1, perches), 0, gl.RGBA, gl.FLOAT, T);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
}

// ---------------------------------------------------------------- the finger

const hand = { on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0, rest: 0, touch: false };
const mood = { hawk: 0, hx: 0, hy: 0, lure: 0, calm: 1, quiet: 0 };
function at(e) {
  const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, t = e.timeStamp / 1000, dt = Math.max(t - hand.t, 1 / 240);
  if (hand.on) { const k = 1 - Math.exp(-dt * 30); hand.vx += ((x - hand.x) / dt - hand.vx) * k; hand.vy += ((y - hand.y) / dt - hand.vy) * k; } else hand.vx = hand.vy = 0;
  hand.x = x; hand.y = y; hand.t = t; hand.on = true; time.wake();
}
stage.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; hand.on = false; at(e); hand.touch = true; mood.hawk = Math.max(mood.hawk, .9); mood.hx = hand.x; mood.hy = hand.y; stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !hand.on && !e.movementX && !e.movementY) return; if (e.pointerType === 'mouse' || hand.touch) at(e); });
const leave = () => { hand.on = false; hand.touch = false; };
stage.addEventListener('pointerup', (e) => { hand.touch = false; if (e.pointerType !== 'mouse') leave(); });
stage.addEventListener('pointercancel', leave);
stage.addEventListener('pointerleave', leave);

function feel(dt) {
  const speed = Math.hypot(hand.vx, hand.vy), ease = (k) => 1 - Math.exp(-dt * k);
  hand.vx *= Math.exp(-dt * 7); hand.vy *= Math.exp(-dt * 7);
  const chase = hand.on ? Math.min(1, Math.max(0, (speed - 110) / 620)) : 0;
  mood.hawk += (chase - mood.hawk) * ease(chase > mood.hawk ? 40 : 5);
  if (hand.on) { mood.hx = hand.x; mood.hy = hand.y; }
  hand.rest = hand.on && speed < 60 ? hand.rest + dt : 0;
  mood.lure += ((hand.rest > .22 ? 1 : 0) - mood.lure) * ease(hand.rest > .22 ? 3 : 1.6);
  mood.quiet = hand.on || time.t < 1 ? 0 : mood.quiet + dt;
  mood.calm = time.t < .1 ? 1 : mood.hawk > .2 || time.t < 5 ? 0 : Math.min(1, Math.max(0, (mood.quiet - 1.5) / 7));
}

// ---------------------------------------------------------------- one frame

const common = (P) => { gl.useProgram(P.p); gl.uniform3i(P.u.uGrid, ...grid); gl.uniform2i(P.u.uTiles, ...tiles); gl.uniform3f(P.u.uWorld, W, H, D); gl.uniform1f(P.u.uLens, num('lens', .9) / D); };
function sim(t, dt) {
  feel(dt);
  common(pDrop); bind(gl, 0, now.tex[0], pDrop.u.uP); bind(gl, 1, now.tex[1], pDrop.u.uV); gl.uniform1i(pDrop.u.uRow, row);
  gl.bindFramebuffer(gl.FRAMEBUFFER, near.fbo); gl.viewport(0, 0, near.w, near.h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, N); gl.disable(gl.BLEND);
  common(pBlur); bind(gl, 0, near.tex[0], pBlur.u.uField); bind(gl, 1, near.tex[1], pBlur.u.uMood); draw(gl, soft.fbo, soft.w, soft.h);

  common(pFly); const u = pFly.u;
  bind(gl, 0, now.tex[0], u.uP); bind(gl, 1, now.tex[1], u.uV); bind(gl, 2, soft.tex[0], u.uField); bind(gl, 3, soft.tex[1], u.uMood); bind(gl, 4, perch, u.uPerch); gl.uniform1i(u.uPerches, perches);
  gl.uniform1f(u.uDt, dt); gl.uniform1f(u.uT, t + num('from', 0)); gl.uniform1f(u.uCalm, mood.calm); gl.uniform1f(u.uNight, theme.now === 'dark' ? 1 : 0);
  const size = Math.min(W, H), L = mood.lure, mix = (a, b) => a + (b - a) * L;
  gl.uniform4f(u.uHawk, mood.hx, mood.hy, num('reach', wide ? 130 : 84), mood.hawk);
  gl.uniform4f(u.uRule, num('align', 1.6), num('press', 1.4), num('home', 1) * mix(1, 2.6), num('air', wide ? 1.3 : 1.6) * mix(1, .45));
  gl.uniform1f(u.uSpeed, num('speed', wide ? 190 : 130)); gl.uniform1f(u.uRho, num('rho', wide ? 4 : 3.5)); gl.uniform1f(u.uTurn, num('turn', 2.2)); gl.uniform1f(u.uClear, num('clear', wide ? 44 : 27)); gl.uniform2f(u.uLag, num('lag', 1.15), num('pull', 9)); gl.uniform1f(u.uFold, num('fold', wide ? 1.6 : 1.3));
  const cx = W * num('cx', wide ? .52 : .52), cy = H * num('cy', wide ? .36 : .38);
  gl.uniform3f(u.uHome, mix(cx + W * .1 * Math.sin(t * .5), hand.x), mix(cy + H * .05 * Math.sin(t * .37 + 1), hand.y), D * .5);
  gl.uniform3f(u.uRoom, mix(W * num('rx', wide ? .75 : .5), size * .2), mix(H * num('ry', .3), size * .2), D * mix(.45, .22));
  gl.uniform1f(u.uLone, 1 - num('lone', wide ? .0011 : .0026)); gl.uniform4fv(u.uBox, boxes.slice(0, 14).flat()); gl.uniform1i(u.uBoxes, Math.min(14, boxes.length)); gl.uniform1i(u.uNames, 1);
  draw(gl, next.fbo, row, row); [now, next] = [next, now];
}
const moon = () => [W * num('mx', wide ? .6 : .52), H * num('my', wide ? .37 : .36), num('mr', wide ? H * .31 : W * .39)];
function show() {
  const look = INK[theme.now]; common(pBird); const u = pBird.u;
  bind(gl, 0, now.tex[0], u.uP); bind(gl, 1, now.tex[1], u.uV); gl.uniform1i(u.uRow, row);
  gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uDot, num('dot', wide ? 1.25 : 1.15)); gl.uniform1f(u.uBird, num('bird', wide ? 3.4 : 4)); gl.uniform1f(u.uT, time.t); gl.uniform1f(u.uNight, theme.now === 'dark' ? 1 : 0);
  gl.uniform3fv(u.uInk, look.ink.flatMap(hex)); gl.uniform4fv(u.uQuiet, quiet.slice(0, 6).flat()); gl.uniform1i(u.uQuiets, Math.min(6, quiet.length));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(...hex(look.paper), 1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform1f(u.uLone, 1 - num('lone', wide ? .0011 : .0026)); gl.uniform3fv(u.uPaper, hex(look.paper)); gl.uniform3f(u.uMoon, ...moon());
  if (look.moon) {
    const m = pMoon.u; gl.disable(gl.DEPTH_TEST); gl.useProgram(pMoon.p); gl.uniform3f(m.uMoon, ...moon()); gl.uniform3fv(m.uPaper, hex(look.paper)); gl.uniform3fv(m.uFace, hex(look.moon[0])); gl.uniform3fv(m.uSea, hex(look.moon[1]));
    gl.uniform1f(m.uDpr, dpr); gl.uniform1f(m.uDot, num('dot', wide ? 1.25 : 1.15)); gl.uniform1f(m.uH, canvas.height); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.useProgram(pBird.p); gl.enable(gl.DEPTH_TEST);
  }
  gl.drawArrays(gl.POINTS, 0, N); gl.disable(gl.DEPTH_TEST);
}

time = clock((t, dt, last = true) => { sim(t, dt); if (last) show(); });
document.fonts.ready.then(async () => {
  await Promise.all([document.fonts.load('600 60px Host'), document.fonts.load('500 16px Host')]);
  fit(); show();
  if (still) { for (let i = 0; i < 240; i++) sim(2 + i / 60, 1 / 60); show(); } else if (!time.manual) time.wake();
  root.dataset.ready = '1';
});
let wait; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { if (Math.abs(stage.clientWidth - W) > 1 || Math.abs(stage.clientHeight - H) > 120) { fit(); show(); } }, 120); });
window.__lab = { step: (dt, n) => time.step(dt, n), hand, mood, touch(x, y, vx = 0, vy = 0) { Object.assign(hand, { on: true, x, y, vx, vy }); }, leave };
