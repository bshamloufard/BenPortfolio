import { getGL, program, bind, draw, themeState, clock } from '../kit/gl.js';
import * as S from './sim.js';
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);
const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const gl = getGL(canvas);
gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
let time;
const theme = themeState(() => time?.wake());
if (q.has('look')) theme.set(q.get('look'));
const pSpawn = program(gl, S.SPAWN, undefined, 'spawn'), pFly = program(gl, S.FLY, undefined, 'fly'), pDrop = program(gl, S.DROP_F, S.DROP_V, 'drop'), pBlur = program(gl, S.BLUR, undefined, 'blur'), pBird = program(gl, S.BIRD_F, S.BIRD_V, 'bird');
const row = num('row', 192), N = row * row;
let W, H, D, dpr, grid, tiles, A, B, f0, f1, boxes = [];
const hawk = [0, 0, 90, 0];
function mrt(w, h) {
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); const tex = [];
  for (let i = 0; i < 2; i++) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); tex.push(t); }
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); return { fbo, tex, w, h };
}
function flat(w, h) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { tex: t, fbo, w, h }; }
const common = (P) => { gl.useProgram(P.p); gl.uniform3i(P.u.uGrid, ...grid); gl.uniform2i(P.u.uTiles, ...tiles); gl.uniform3f(P.u.uWorld, W, H, D); };
function fit() {
  const r = stage.getBoundingClientRect(); W = r.width; H = r.height; D = Math.min(W, H) * num('deep', 1.1); dpr = Math.min(devicePixelRatio, 3);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const c = num('grid', 15); grid = [Math.ceil(W / c), Math.ceil(H / c), 16]; tiles = [4, 4];
  A = mrt(row, row); B = mrt(row, row); f0 = flat(grid[0] * 4, grid[1] * 4); f1 = flat(grid[0] * 4, grid[1] * 4);
  boxes = [];
  for (const el of stage.querySelectorAll('h1, .line, nav a')) { const range = document.createRange(); range.selectNodeContents(el); for (const b of range.getClientRects()) boxes.push([b.left - r.left, b.top - r.top, b.right - r.left, b.bottom - r.top]); }
  common(pSpawn); draw(gl, A.fbo, row, row);
}
function sim(dt) {
  common(pDrop); bind(gl, 0, A.tex[0], pDrop.u.uP); bind(gl, 1, A.tex[1], pDrop.u.uV); gl.uniform1i(pDrop.u.uRow, row);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f0.fbo); gl.viewport(0, 0, f0.w, f0.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, N); gl.disable(gl.BLEND);
  common(pBlur); bind(gl, 0, f0.tex, pBlur.u.uField); draw(gl, f1.fbo, f1.w, f1.h);
  common(pFly); bind(gl, 0, A.tex[0], pFly.u.uP); bind(gl, 1, A.tex[1], pFly.u.uV); bind(gl, 2, f1.tex, pFly.u.uField);
  const t = time.t; gl.uniform1f(pFly.u.uDt, dt); gl.uniform1f(pFly.u.uT, t); gl.uniform4fv(pFly.u.uHawk, hawk);
  gl.uniform4f(pFly.u.uRule, num('align', 1.6), num('press', 1.4), num('home', 1), num('air', .55)); gl.uniform1f(pFly.u.uSpeed, num('speed', 130)); gl.uniform1f(pFly.u.uRho, num('rho', 5));
  gl.uniform1f(pFly.u.uTurn, num('turn', 2.2)); gl.uniform1f(pFly.u.uFold, num('fold', .9)); gl.uniform1f(pFly.u.uLens, num('lens', .9) / Math.min(W, H));
  gl.uniform3f(pFly.u.uHome, W * (.5 + .1 * Math.sin(t * .5)), H * (num('cy', .47) + .06 * Math.sin(t * .37 + 1)), D * .5);
  gl.uniform3f(pFly.u.uRoom, W * num('rx', .5), H * num('ry', .3), D * .45);
  gl.uniform4fv(pFly.u.uBox, boxes.slice(0, 12).flat()); gl.uniform1i(pFly.u.uBoxes, Math.min(12, boxes.length));
  draw(gl, B.fbo, row, row); [A, B] = [B, A];
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const PAL = { light: ['#e9e9e4', '#0f0f0e', '#0f0f0e', '#1c43ff'], dark: ['#08090b', '#fff3d0', '#ffb21c', '#1c43ff'] };
const pal = (q.get('pal') || '').split(',').filter(Boolean).map((c) => '#' + c);
function show() {
  const c = (pal.length ? pal : PAL[theme.now]).map(hex); common(pBird); bind(gl, 0, A.tex[0], pBird.u.uP); bind(gl, 1, A.tex[1], pBird.u.uV); gl.uniform1i(pBird.u.uRow, row);
  gl.uniform2f(pBird.u.uRes, W, H); gl.uniform1f(pBird.u.uDpr, dpr); gl.uniform1f(pBird.u.uUnit, num('unit', .5)); gl.uniform1f(pBird.u.uLens, num('lens', .9) / Math.min(W, H)); gl.uniform1f(pBird.u.uT, time.t); gl.uniform3fv(pBird.u.uInk, [...c[1], ...c[2], ...c[3]]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(...c[0], 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.POINTS, 0, N);
}
time = clock((t, dt, last = true) => { sim(dt); if (last) show(); });
document.fonts.ready.then(async () => { await document.fonts.load('500 17px Text'); fit(); if (!time.manual) time.wake(); document.documentElement.dataset.ready = '1'; });
window.__lab = { step: (dt, n) => time.step(dt, n), hawk };
