import { getGL, program, pair, bind, draw, themeState, clock } from '../kit/gl.js';
import * as S from './sim.js';
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);
const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const gl = getGL(canvas);
let time;
const theme = themeState(() => time?.wake());
if (q.has('look')) theme.set(q.get('look'));
const pSeed = program(gl, S.SEED, undefined, 'seed');
const pStep = program(gl, S.STEP, undefined, 'step');
const pShow = program(gl, S.SHOW, undefined, 'show');
const cell = num('cell', 2);
let W, H, w, h, k, state;
const finger = [0, 0, 14, 0];
function fit() {
  const r = stage.getBoundingClientRect();
  W = r.width; H = r.height;
  w = Math.ceil(W / cell); h = Math.ceil(H / cell);
  k = Math.max(1, Math.round(cell * devicePixelRatio));
  canvas.width = w * k; canvas.height = h * k;
  canvas.style.width = w * cell + 'px'; canvas.style.height = h * cell + 'px';
  state = pair(gl, w, h, { internal: gl.RGBA32UI, format: gl.RGBA_INTEGER, type: gl.UNSIGNED_INT });
  const boxes = [];
  for (const el of stage.querySelectorAll('h1, .line, nav a')) {
    const range = document.createRange(); range.selectNodeContents(el);
    for (const b of range.getClientRects()) boxes.push([b.left - r.left, b.top - r.top + b.height * .12, b.right - r.left, b.bottom - r.top - b.height * .12]);
  }
  gl.useProgram(pSeed.p);
  gl.uniform4fv(pSeed.u.uBox, boxes.slice(0, 16).flat()); gl.uniform1i(pSeed.u.uBoxes, Math.min(16, boxes.length));
  gl.uniform1f(pSeed.u.uSeed, num('seed', 11.7)); gl.uniform1f(pSeed.u.uCell, cell); gl.uniform2f(pSeed.u.uSize, w, h);
  gl.uniform1f(pSeed.u.uShore, num('shore', 14)); gl.uniform1f(pSeed.u.uBay, num('bay', 60));
  draw(gl, state.write.fbo, w, h); state.swap();
}
function sim() {
  const P = pStep; gl.useProgram(P.p); bind(gl, 0, state.read.tex, P.u.uState);
  gl.uniform1f(P.u.uK, num('k', .3)); gl.uniform1f(P.u.uM, num('m', .5)); gl.uniform1f(P.u.uDt, num('dt', .5));
  gl.uniform1f(P.u.uDiff, num('diff', .02)); gl.uniform1f(P.u.uUp, num('up', 1)); gl.uniform4fv(P.u.uFinger, finger);
  draw(gl, state.write.fbo, w, h); state.swap();
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const PAL = { light: ['#f1eee5', '#e9b48a', '#c2481f', '#15150f', '#1c43ff', '#15150f'], dark: ['#0a0a0a', '#2a2725', '#0a0a0a', '#0a0a0a', '#ff6a1c', '#ffd23c'] };
const pal = (q.get('pal') || '').split(',').filter(Boolean).map((c) => '#' + c);
function show() {
  const P = pShow; gl.useProgram(P.p); bind(gl, 0, state.read.tex, P.u.uState);
  gl.uniform2f(P.u.uSize, w, h); gl.uniform1f(P.u.uK2, k);
  gl.uniform3fv(P.u.uPal, (pal.length ? pal : PAL[theme.now]).flatMap(hex));
  gl.uniform4f(P.u.uTone, num('steep', .5), num('t0', .1), num('t1', .85), num('sh', .9)); gl.uniform2f(P.u.uRiver, num('r1', 60), num('r2', 400));
  draw(gl, null, canvas.width, canvas.height);
}
function frame(t, dt, last = true) { for (let i = 0; i < num('sub', 4); i++) sim(); if (last) show(); }
time = clock(frame);
document.fonts.ready.then(async () => {
  await Promise.all([document.fonts.load('500 40px Name'), document.fonts.load('500 17px Text')]);
  fit();
  if (!time.manual) time.wake();
  document.documentElement.dataset.ready = '1';
});
window.__lab = { step: (dt, n) => time.step(dt, n), finger };
