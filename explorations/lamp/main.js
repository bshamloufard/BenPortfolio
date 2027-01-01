import { getGL, program, bind, draw, paintText, themeState, clock } from '../kit/gl.js';
import frag from './lamp.glsl';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);
const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const h1 = stage.querySelector('h1');
const gl = getGL(canvas);
const main = program(gl, frag, undefined, 'lamp');

let W = 0, H = 0, dpr = 1, maskScale = 1;
const mask = gl.createTexture();
let time;
const theme = themeState(() => time?.wake());
if (q.has('look')) theme.set(q.get('look'));

function fit() {
  const r = stage.getBoundingClientRect();
  W = r.width; H = r.height;
  dpr = Math.min(devicePixelRatio || 1, num('maxdpr', 3));
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  // justify the surname to the column
  const span = h1.lastElementChild;
  h1.style.fontSize = '100px';
  span.style.display = 'inline-block';
  const w = span.getBoundingClientRect().width;
  span.style.display = '';
  h1.style.fontSize = Math.floor((100 * h1.clientWidth) / w * num('fs', 1)) + 'px';
  if (q.has('top')) h1.style.top = num('top', 120) + 'px';
  if (q.has('one')) h1.style.whiteSpace = 'nowrap', h1.querySelectorAll('span').forEach((s) => (s.style.display = 'inline'));
  maskScale = Math.min(2, 2048 / Math.max(W, H));
  const c = document.createElement('canvas');
  c.width = Math.round(W * maskScale); c.height = Math.round(H * maskScale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height);
  paintText(ctx, h1, r, maskScale, '#f00');
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, mask);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const PAL = {
  light: ['#14130f', '#ff4a1c', '#1c43ff', '#f4f1ea'],
  dark: ['#0b0b0c', '#1c43ff', '#ff4a1c', '#fff6e6'],
};
const pal = (q.get('pal') || '').split(',').filter(Boolean).map((c) => '#' + c);

function frame() {
  const look = theme.now;
  gl.useProgram(main.p);
  bind(gl, 0, mask, main.u.uMask);
  gl.uniform2f(main.u.uRes, W, H);
  gl.uniform1f(main.u.uDpr, dpr);
  gl.uniform1f(main.u.uMaskScale, maskScale);
  gl.uniform1f(main.u.uPitch, num('pitch', W < 700 ? 6.55 : 8));
  gl.uniform1f(main.u.uPlate, num('h', 90));
  const u = W < 700 ? 1 : 1.9;
  gl.uniform1f(main.u.uFall, num('fall', 1));
  gl.uniform1f(main.u.uNight, look === 'dark' ? 1 : 0);
  gl.uniform4fv(main.u.uLamp, [
    num('x0', .8) * W, num('y0', .25) * H, num('z0', 420) * u, num('r0', 80) * u,
    num('x1', .2) * W, num('y1', .1) * H, num('z1', 420) * u, num('r1', 160) * u,
  ]);
  gl.uniform2f(main.u.uGain, num('g0', .8), num('g1', .8));
  gl.uniform3fv(main.u.uPal, (pal.length ? pal : PAL[look]).flatMap(hex));
  draw(gl, null, canvas.width, canvas.height);
  return false;
}

time = clock(frame);
document.fonts.ready.then(async () => {
  await Promise.all([document.fonts.load('400 40px Name'), document.fonts.load('500 17px Text')]);
  fit();
  time.manual ? time.step(0) : time.wake();
  document.documentElement.dataset.ready = '1';
});
addEventListener('resize', () => { fit(); time.wake(); });
window.__lab = { step: (dt, n) => time.step(dt, n) };
