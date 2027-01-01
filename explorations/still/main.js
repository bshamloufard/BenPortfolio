// At rest this page is only type. But the type is ink in still water: pull a finger through it and the letters run, let go and
// the water runs backwards until every one of them is back in its place. Slow water really does that. Nothing is played back
// from a film: each push of the finger is kept, and undone, last one first.
import { program, themeState, clock, bind, pair, draw, paintText } from '../kit/gl.js';
import noise from '../daylight/noise.js';
import flowGl from './flow.glsl';
import inkGl from './ink.glsl';
import street from './street.webp';

const q = new URLSearchParams(location.search), root = document.documentElement;
const still = q.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), smooth = (x) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const big = innerWidth >= 960, dpr = devicePixelRatio || 1, CELL = +q.get('cell') || Math.max(1, Math.round(dpr)), FINE = Math.min(2, CELL), Q = dpr; // one grain of ink is CELL x CELL pixels of the screen, and in the photograph never more than two
const WIDE = big ? 34 : 25, MAP = 2; // the width of a finger, and the mesh of the water, in css pixels
//              paper                 ink                   quiet ink             ink one, light one    ink two, light two    a wake                a wake at its brightest
const LOOK = [['#fbfbf9', '#080b11'], ['#15161a', '#eceeea'], ['#6a6c74', '#8d95a3'], ['#2a4bff', '#4fb4ff'], ['#ff4a26', '#ffb07a'], ['#c3ccff', '#123a9c'], ['#8fa0ff', '#4fd6ff']].map((p) => p.flatMap(rgb));

$('figure', $('#bair')).insertAdjacentHTML('afterbegin', `<div class="shot"><img src="${street}" alt="A panoramic street-view frame of a forest road below mountain cliffs" draggable="false"><canvas aria-hidden="true"></canvas></div>`);
const N = Uint8Array.from(atob(noise), (c) => c.charCodeAt(0)), bn = (x, y) => (N[(y & 127) * 128 + (x & 127)] + .5) / 256;
const picture = $('.shot'), img = $('img', picture), dots = $('canvas', picture), DEEP = ['#0c1728', '#14273f'].flatMap(rgb); let tone = null;
function develop() { // the photograph as so much ink, or at night so much light, and then as dots on the same grid as everything else
  const w = img.naturalWidth, h = img.naturalHeight, c = tone || document.createElement('canvas'), dark = night(); if (!w) return; c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }), m = document.createElement('canvas'), grey = (b, i) => (b[i] * .3 + b[i + 1] * .59 + b[i + 2] * .11) / 255; g.imageSmoothingQuality = 'high'; m.width = 18; m.height = 7; const mg = m.getContext('2d'); mg.imageSmoothingQuality = 'high'; mg.drawImage(img, 0, 0, 18, 7);
  g.drawImage(m, 0, 0, w, h); const a0 = g.getImageData(0, 0, w, h).data; g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, w, h), a = d.data; // every part of it is compared with what is around it, as an eye would
  for (let i = 0; i < a.length; i += 4) { const k = grey(a0, i), l = clamp((.45 + (k - .5) * .72 + (grey(a, i) - k) * 1.4) / .9) ** (dark ? 1 : .8); a[i] = 255 * (dark ? l * .92 : 1 - l); a[i + 1] = a[i + 2] = 0; } g.putImageData(d, 0, 0); tone = c;
  const r = picture.getBoundingClientRect(), W = Math.round((r.width * Q) / FINE), H = Math.round((r.height * Q) / FINE); if (!W || !H) return; const s = document.createElement('canvas'); s.width = W; s.height = H; const k = s.getContext('2d', { willReadFrequently: true }); k.imageSmoothingQuality = 'high'; k.drawImage(c, 0, 0, W, H);
  const o = k.getImageData(0, 0, W, H), b = o.data, x0 = Math.floor(((r.left + scrollX) * Q) / FINE), y0 = Math.floor(((r.top + scrollY) * Q) / FINE), ink = LOOK[1].slice(dark ? 3 : 0, dark ? 6 : 3).map((v) => v * 255);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const on = b[i] / 255 > bn(x + x0, y + y0); b[i] = ink[0]; b[i + 1] = ink[1]; b[i + 2] = ink[2]; b[i + 3] = on ? 255 : 0; } dots.width = W; dots.height = H; dots.getContext('2d').putImageData(o, 0, 0);
}
function deepen() { // night water: a little light from the surface, and dark below
  const H = Math.ceil((900 * Q) / CELL), c = document.createElement('canvas'); c.width = 128; c.height = H; const g = c.getContext('2d'), o = g.createImageData(128, H), b = o.data, col = [0, 3].map((k) => DEEP.slice(k, k + 3).map((v) => v * 255));
  for (let y = 0, i = 0; y < H; y++) { const d = .5 * Math.exp((-y * CELL) / Q / 300); for (let x = 0; x < 128; x++, i += 4) { const t = bn(x + 61, y + 29); if (t >= d) continue; const k = col[t < d * d * .8 ? 1 : 0]; b[i] = k[0]; b[i + 1] = k[1]; b[i + 2] = k[2]; b[i + 3] = 255; } }
  g.putImageData(o, 0, 0); root.style.setProperty('--deep', `url(${c.toDataURL()})`); root.style.setProperty('--deep-size', `${(128 * CELL) / Q}px ${(H * CELL) / Q}px`);
}

// ---- the page as ink ---------------------------------------------------------------------------------------
const canvas = $('.water canvas');
let gl = q.has('nogl') || still ? null : canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
if (gl && !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) gl = null;
const level = (el) => { return getComputedStyle(el).color === getComputedStyle(document.body).color ? '#f00' : '#ff0'; }; // red is how much ink, green is how much of it is the quiet kind
function paintInk(g, el, o, T, all) { // type, lines and pictures, all as how much ink there is
  paintText(g, el, o, T, level, all);
  for (const s of $$('svg', el)) { const r = s.getBoundingClientRect(), k = (r.width / 16) * T; if (!k) continue; g.setTransform(k, 0, 0, k, (r.left - o.left) * T, (r.top - o.top) * T); g.strokeStyle = '#f00'; g.lineWidth = 1.25; g.lineCap = g.lineJoin = 'round'; for (const p of $$('path', s)) if (getComputedStyle(p).opacity !== '0') g.stroke(new Path2D(p.getAttribute('d'))); g.setTransform(1, 0, 0, 1, 0, 0); }
  if (el.contains(picture) && tone && (all || getComputedStyle(picture).visibility !== 'hidden')) { const r = picture.getBoundingClientRect(); g.drawImage(tone, (r.left - o.left) * T, (r.top - o.top) * T, r.width * T, r.height * T); }
}
function upload(tex, c, wrap) {
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, c); c.width = c.height = 0; gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const a = gl.getExtension('EXT_texture_filter_anisotropic'); if (a) gl.texParameteri(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 4);
}
let photo = [0, 0, 0, 0], flow, pen, sheet, rowTex, colour, grain, map, page = { w: 1, h: 1 }, fresh = false;
if (gl) {
  flow = program(gl, flowGl, undefined, 'flow'); pen = program(gl, inkGl, undefined, 'ink'); sheet = gl.createTexture(); rowTex = gl.createTexture(); colour = gl.createTexture(); grain = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, grain); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 128, 128, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(atob(noise), (c) => c.charCodeAt(0)));
  for (const a of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, a, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_2D, rowTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
}
function print() { // the whole page, once, whenever it has changed
  if (!gl) return; fresh = true; const W = root.clientWidth, H = Math.max(document.body.scrollHeight, innerHeight), T = Math.min(dpr, Math.sqrt(15e6 / (W * H)));
  const c = document.createElement('canvas'); c.width = Math.round(W * T); c.height = Math.round(H * T); const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  const o = { left: -scrollX, top: -scrollY }; paintInk(g, $('main'), o, T);
  for (const a of rows) { const r = a.el.getBoundingClientRect(), x = (r.left + scrollX) * T, y = Math.round((r.top + scrollY) * T); g.fillStyle = 'rgb(41,41,0)'; g.fillRect(x, y, r.width * T, T); if (!a.el.nextElementSibling && (innerWidth < 960 || a.el.closest('section').matches(':last-of-type'))) g.fillRect(x, Math.round((r.bottom + scrollY) * T), r.width * T, T); }
  const i = picture.getBoundingClientRect(); photo = getComputedStyle(picture).visibility === 'hidden' ? [0, 0, 0, 0] : [i.left + scrollX, i.top + scrollY, i.right + scrollX, i.bottom + scrollY];
  page = { w: W, h: H }; upload(sheet, c);
}
let area = { y: 0, w: 0, h: 0 };
function anchor(force) { // a pane of glass, a little higher than the window, which scrolls with the page
  const w = root.clientWidth, top = scrollY, all = Math.max(document.body.scrollHeight, innerHeight); if (!force && w === area.w && top >= area.y && top + innerHeight <= area.y + area.h) return;
  const pad = Math.round(innerHeight * .3), y = Math.max(0, top - pad), h = Math.min(innerHeight + pad * 2, all - y), W = Math.ceil(w * Q), H = Math.ceil(h * Q);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; canvas.style.width = W / Q + 'px'; canvas.style.height = H / Q + 'px'; }
  if (!map || map.read.w !== Math.ceil(w / MAP) || map.read.h !== Math.ceil(h / MAP)) { map?.free(); map = pair(gl, Math.ceil(w / MAP), Math.ceil(h / MAP), { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }); }
  area = { y, w, h }; canvas.style.transform = `translate(0,${y}px)`; clear();
}
let box = null, wake = 0;
function clear() { steps.length = 0; queue.length = 0; run = null; box = null; wake = 0; for (let i = 0; i < 2; i++) { gl.bindFramebuffer(gl.FRAMEBUFFER, map.read.fbo); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); map.swap(); } }

// ---- the water ---------------------------------------------------------------------------------------------
const steps = [], queue = []; let run = null, hold = null, lastPush = 0;
// There are three waters, and a finger stirs the one it went into: the sentence at the top, the photograph, and everything else.
// The name and the links belong to none of them, so they stay where you aimed
const SEA = { f: [-1e4, -1e4, 2e4, 2e4], e: [1, 1, 1, 1] };
function shores(y, el) {
  const top = (e) => e.getBoundingClientRect().top + scrollY, s = $('.big'), a = top(s), b = top($('.text')), up = Math.min(40, a - ($('.top').getBoundingClientRect().bottom + scrollY)); if (el && picture.contains(el)) { const r = picture.getBoundingClientRect(), e = Math.min(34, r.height * .22); return { f: [r.left + scrollX, r.top + scrollY, r.right + scrollX, r.bottom + scrollY], e: [e, e, e, e], photo: Math.min(64, r.height * .4) }; }
  const h = s.offsetHeight; return y < b - 2 ? { f: [-200, a - up, 2e4, b + 1], e: [1, up + 8, 1, Math.max(12, b - a - h)], big: true } : { f: [-200, b - 2, 2e4, 2e4], e: [1, 14, 1, 1] };
}
function stir(x0, y0, x1, y1, force = 1, sea = shores(y0)) {
  const dx = (x1 - x0) * force, dy = (y1 - y0) * force, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (WIDE * .3)));
  for (let i = 0; i < n; i++) { const k = (i + .5) / n, s = { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, dx: dx / n, dy: dy / n, sea }; queue.push(s); steps.push(s); }
  lastPush = ticker.t; run = null; ticker.wake();
}
function push(s, sign, calm, gain, pull) {
  const u = flow.u, W = map.read.w, H = map.read.h; if (s) { const m = WIDE * 7, c = s.sea.f, b = [Math.max(s.x - m, c[0]), Math.max(s.y - m, c[1]) - area.y, Math.min(s.x + m, c[2]), Math.min(s.y + m, c[3]) - area.y]; box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b; } if (!box) return;
  const sea = s?.sea || SEA; gl.useProgram(flow.p); gl.uniform4f(u.uShore, sea.f[0], sea.f[1] - area.y, sea.f[2], sea.f[3] - area.y); gl.uniform4f(u.uBeach, ...sea.e); scissor(box, 1 / MAP, W, H); bind(gl, 0, map.read.tex, u.uMap); gl.uniform2f(u.uSize, W * MAP, H * MAP); gl.uniform1f(u.uCell, MAP); gl.uniform1f(u.uWide, WIDE); gl.uniform1f(u.uCalm, calm); gl.uniform1f(u.uWake, gain); gl.uniform1f(u.uPull, pull);
  gl.uniform4f(u.uPush, s ? s.x : 0, s ? s.y - area.y : 0, s ? s.dx * sign : 0, s ? s.dy * sign : 0); draw(gl, map.write.fbo, W, H); map.swap();
}
function scissor(b, k, W, H, flip) { const x0 = clamp(Math.floor(b[0] * k), 0, W), x1 = clamp(Math.ceil(b[2] * k), 0, W), y0 = clamp(Math.floor(b[1] * k), 0, H), y1 = clamp(Math.ceil(b[3] * k), 0, H); gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, flip ? H - y1 : y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)); }

// ---- the jobs: the text of each is wound up in the line above it, and unwinds ------------------------------
const rows = $$('article').map((el) => ({ el, btn: $('button', el), more: $('.more', el), inner: $('.more > div', el), to: 0, h: 0, v: 0, k: 1, H: 0 }));
let moving = null; // the one row that is opening or closing in ink
function toggle(r, want = !r.to) {
  for (const o of rows) if (o !== r && o.to) { o.to = 0; o.btn.setAttribute('aria-expanded', 'false'); }
  r.to = want ? 1 : 0; r.btn.setAttribute('aria-expanded', want); r.more.style.visibility = 'visible'; r.H = r.inner.offsetHeight; const im = $('.shot', r.inner); r.shot = im ? [im.getBoundingClientRect().top, im.getBoundingClientRect().bottom].map((v) => v - r.more.getBoundingClientRect().top) : [0, 0];
  if (gl && area.w) { const o = r.more.getBoundingClientRect(), W = o.width, T = dpr, c = document.createElement('canvas'); c.width = Math.round(W * T); c.height = Math.round(r.H * T); const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); paintInk(g, r.inner, o, T, true); upload(rowTex, c, true); anchor(); moving = r; }
  fresh = false; ticker.wake();
}

// ---- drops: a small one under every finger, and a big one that is the other half of the day ------------------
const drop = { x: 0, y: 0, r: 0, v: 0, to: 0, sea: SEA }; let turn = null, show = 1, full = 0;
const night = () => root.dataset.look === 'dark';
function turnDay(x, y) { if (turn) return; if (!gl) return theme.toggle(); anchor(); if (!fresh) print(); turn = { x, y: y - area.y, t: 0, far: Math.hypot(Math.max(x, area.w - x), Math.max(y - scrollY, scrollY + innerHeight - y)) + 40 }; ticker.wake(); }

function paint(t) {
  const W = canvas.width, H = canvas.height, u = pen.u; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  const view = [0, scrollY - area.y - 60, area.w, scrollY - area.y + innerHeight + 60]; let b = box && [...box]; const add = (c) => { b = b ? [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])] : c; };
  if (drop.r > .5) { const m = Math.max(90, drop.r * 3.2); add([drop.x - m, drop.y - m, drop.x + m, drop.y + m]); } let bl = [0, 0, 0, 0];
  if (moving) { const o = moving.more.getBoundingClientRect(); bl = [o.left, o.top + scrollY - area.y, o.width, Math.max(moving.h, .01)]; add([Math.max(0, o.left - 120), bl[1], Math.min(area.w, o.right + 120), bl[1] + bl[3]]); }
  if (turn || full) b = view; const top = scrollY - area.y, parts = []; if (b) parts.push([Math.max(b[0], view[0]), Math.max(b[1], view[1]), Math.min(b[2], view[2]), Math.min(b[3], view[3])]);
  if (walls && !(turn || full)) { const h = 190; for (const [y0, y1] of [[top - 60, top + h], [top + innerHeight - h, top + innerHeight + 60]]) { if (!b) parts.push([0, y0, area.w, y1]); else { if (y0 < parts[0][1]) parts.push([0, y0, area.w, Math.min(y1, parts[0][1])]); if (y1 > parts[0][3]) parts.push([0, Math.max(y0, parts[0][3]), area.w, y1]); } } }
  if (!parts.length) return; gl.useProgram(pen.p); gl.uniform3f(u.uWalls, top, top + innerHeight, walls);
  bind(gl, 0, map.read.tex, u.uMap); bind(gl, 1, sheet, u.uSheet); bind(gl, 2, grain, u.uNoise); bind(gl, 3, rowTex, u.uRow); bind(gl, 4, colour, u.uColour); gl.uniform3fv(u.uDeep, DEEP); { const s = drop.sea; gl.uniform4f(u.uShore, s.f[0], s.f[1] - area.y, s.f[2], s.f[3] - area.y); gl.uniform4f(u.uBeach, ...s.e); }
  gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uSize, map.read.w * MAP, map.read.h * MAP); gl.uniform2f(u.uPage, page.w, page.h); gl.uniform1f(u.uTop, area.y); gl.uniform1f(u.uQ, Q); gl.uniform1f(u.uNight, night() ? 1 : 0); gl.uniform1f(u.uShow, show); gl.uniform1f(u.uFull, full); gl.uniform1f(u.uCell, CELL); gl.uniform1f(u.uFine, FINE); gl.uniform4f(u.uPhoto, ...photo); gl.uniform2f(u.uShot, ...(moving?.shot || [0, 0]));
  gl.uniform4f(u.uDrop, ...(turn ? [turn.x, turn.y, turn.r, 1] : [drop.x, drop.y, drop.r, 0])); gl.uniform4f(u.uBlock, ...bl); gl.uniform3f(u.uTwist, moving ? moving.k : 0, moving ? moving.H : 0, 0);
  ['uPaper', 'uInk', 'uSoft', 'uA', 'uB', 'uLow', 'uHigh'].forEach((n, i) => gl.uniform3fv(u[n], LOOK[i])); for (const p of parts) { scissor(p, Q, W, H, true); gl.drawArrays(gl.TRIANGLES, 0, 3); }
}

let introduced = false, walls = 0, lastY = scrollY;
const ticker = clock((t, dt, last = true) => {
  let live = false;
  for (const r of rows) { // heights, with one critically damped spring; and how far the ink is still wound up
    const goal = r.to ? r.H : 0, w = r.to ? 9 : 13; if (r.h !== goal || r.v) { if (still || !gl) { r.h = goal; r.v = 0; } else { r.v += (w * w * (goal - r.h) - 2 * w * r.v) * dt; r.h += r.v * dt; if (Math.abs(goal - r.h) < .25 && Math.abs(r.v) < 3) { r.h = goal; r.v = 0; } } r.more.style.height = r.to && r.h === goal ? 'auto' : Math.max(0, r.h).toFixed(2) + 'px'; if (!r.to && !r.h) r.more.style.visibility = ''; live = true; }
    if (gl) { r.k += (r.to ? 0 : 1.2) * 0 + ((r.to ? 0 : 1) - r.k) * (1 - Math.exp(-dt * (r.to ? 4.6 : 7))); if (r.to && r.k < .0012) r.k = 0; }
    if (moving === r) { live = true; if ((r.to && !r.k && r.h === goal) || (!r.to && !r.h)) moving = null; }
  }
  if (!gl || !area.w) return live; if (!hold && !steps.length && !turn && !moving) anchor();
  // what the finger did since the last frame, and then, when it has let go, the same things backwards
  let calm = Math.exp(-dt / .42); for (const s of queue.splice(0)) { push(s, 1, calm, introduced ? .07 : 0, 1); calm = 1; wake = 1; }
  if (!hold && steps.length) {
    if (!run && t - lastPush > (introduced ? .1 : .22)) run = { n: steps.length, t: 0, T: introduced ? clamp(.5 + steps.length * .005, .55, 1.5) : 1.9 };
    if (run) { run.t += dt; const left = Math.floor(run.n * (1 - smooth(run.t / run.T))); while (steps.length > left) { const s = steps.pop(); push(s, -1, calm, introduced ? .018 : 0, 1); calm = 1; } } live = true;
  }
  if (hold) live = true; wake *= calm;
  if (!steps.length && box) { push(null, 0, Math.exp(-dt / .42), 0, Math.exp(-dt * 11)); run ||= { end: 0 }; run.end = (run.end || 0) + dt; if (run.end > .9) clear(); introduced = true; live = true; } else if (calm < 1 && box) push(null, 0, calm, 0, 1);
  { const w = drop.to > drop.r ? 26 : 13; drop.v += (w * w * (drop.to - drop.r) - 2 * w * drop.v) * dt; drop.r += drop.v * dt; if (drop.r < .3 && !drop.to) { drop.r = drop.v = 0; } else live = true; }
  { const v = (scrollY - lastY) / dt; lastY = scrollY; const to = still ? 0 : clamp(v * .026, -64, 64); walls += (to - walls) * (1 - Math.exp(-dt * (Math.abs(to) > Math.abs(walls) ? 16 : 7))); if (Math.abs(walls) < .3 && !to) walls = 0; else live = true; }
  if (turn) { turn.t += dt; const k = clamp(turn.t / 1.15); turn.r = turn.far * (k * k * (3 - 2 * k)); live = true; if (k >= 1) { theme.toggle(); turn = null; full = 1; show = 1; print(); } }
  else if (full) { show -= dt / .3; live = true; if (show <= 0) { full = 0; show = 1; } }
  if (last) paint(t); if (!live) { if (!fresh) print(); } return live;
}, true);
const word = () => { $('.look span').textContent = night() ? 'Day' : 'Night'; }, theme = themeState(() => { word(); develop(); fresh = false; ticker.wake(); }); if (q.get('look')) theme.set(q.get('look'));

// ink runs along a line from where the pointer is
addEventListener('pointerover', (e) => { const l = e.target.closest?.('article button, nav a, footer a'); if (l && !l.contains(e.relatedTarget)) { const r = l.getBoundingClientRect(); l.style.setProperty('--x', e.clientX - r.left + 'px'); } });

// ---- hands -------------------------------------------------------------------------------------------------
let stirred = false; const mouse = { x: 0, y: 0, on: false };
addEventListener('pointerdown', (e) => {
  if (!gl || !e.isPrimary || e.button) return; const sea = shores(e.pageY, e.target), water = sea.photo || e.target.closest?.('.big'); if (e.pointerType === 'mouse' && !water && !e.target.closest('a, button')) return; anchor(); if (!fresh) print(); hold = { sea, still: e.pointerType === 'mouse' && !water, id: e.pointerId, x: e.pageX, y: e.pageY, ox: e.pageX, oy: e.pageY, t: ticker.t, touch: e.pointerType !== 'mouse' }; stirred = false;
  drop.x = e.pageX; drop.y = e.pageY - area.y; drop.sea = sea.big || sea.photo ? sea : SEA; drop.to = sea.photo || (hold.touch ? 30 : 13); ticker.wake();
});
addEventListener('pointermove', (e) => {
  if (!gl) return;
  if (hold && hold.id === e.pointerId) {
    if (hold.still) return; if (!stirred) { if (Math.hypot(e.pageX - hold.ox, e.pageY - hold.oy) < 5) return; stirred = true; drop.to = hold.sea.photo ? hold.sea.photo * .74 : hold.touch ? 16 : 9; }
    const list = e.getCoalescedEvents?.() || []; for (const c of list.length ? list : [e]) { const x = c.pageX ?? e.pageX, y = c.pageY ?? e.pageY; if (Math.hypot(x - hold.x, y - hold.y) < 1.5) continue; stir(hold.x, hold.y, x, y, 1, hold.sea); hold.x = x; hold.y = y; }
    drop.x = hold.x; drop.y = hold.y - area.y; return;
  }
  if (e.pointerType === 'mouse' && !e.buttons) { const over = picture.contains(e.target) && !moving; if (over) { if (!drop.to) { anchor(); if (!fresh) print(); } drop.x = e.pageX; drop.y = e.pageY - area.y; drop.sea = shores(0, picture); drop.to = drop.sea.photo * .84; ticker.wake(); } else if (drop.to) { drop.to = 0; ticker.wake(); } const on = !!e.target.closest?.('.big'); if (on && mouse.on && !moving) { if (!steps.length) { anchor(); if (!fresh) print(); } stir(mouse.x, mouse.y, e.pageX, e.pageY, .2); } mouse.x = e.pageX; mouse.y = e.pageY; mouse.on = on; }
});
const release = (e) => { if (hold && hold.id === e.pointerId) { hold = null; lastPush = ticker.t; drop.to = 0; ticker.wake(); } }; addEventListener('pointerup', release); addEventListener('pointercancel', release);
addEventListener('click', (e) => { if (stirred && e.detail) { e.preventDefault(); e.stopPropagation(); } stirred = false; }, true);
addEventListener('mousedown', (e) => { if (gl && e.detail === 1 && e.target.closest('.big, .shot')) e.preventDefault(); }); // a pull is a stir; a double click still selects
addEventListener('dragstart', (e) => e.preventDefault());
for (const w of [$('.big'), picture]) w.addEventListener('touchmove', (e) => { if (hold && (stirred || ticker.t - hold.t > .16) && e.cancelable) e.preventDefault(); }, { passive: false });
for (const r of rows) r.btn.addEventListener('click', () => toggle(r));
$('.look').addEventListener('click', (e) => { const r = $('.look svg').getBoundingClientRect(); turnDay(r.left + r.width / 2 + scrollX, r.top + r.height / 2 + scrollY); });
addEventListener('scroll', () => ticker.wake(), { passive: true });

// ---- begin -------------------------------------------------------------------------------------------------
Promise.all([...['400', '500'].map((w) => document.fonts.load(w + ' 16px Schibsted')), ...$$('img').map((i) => i.decode().catch(() => {}))]).then(() => {
  root.dataset.ready = '1'; word(); develop(); deepen();
  if (gl) {
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, colour); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img); for (const a of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, a, gl.LINEAR); for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, a, gl.CLAMP_TO_EDGE);
    anchor(true); print();
    if (!q.has('calm')) { // it has just been stirred
      const b = $('.big').getBoundingClientRect(), cx = b.left + b.width * .46, cy = b.top + scrollY + b.height * .52, rx = b.width * .4, ry = b.height * .44, p = (a) => [cx - rx * Math.cos(a), cy + ry * Math.sin(a * 2) * (1 - .2 * Math.sin(a))]; let [x, y] = p(0);
      for (let i = 1; i <= 90; i++) { const [u, v] = p((i / 90) * Math.PI * 2.1); stir(x, y, u, v); x = u; y = v; }
      for (const s of queue.splice(0)) push(s, 1, 1, 0, 1); paint(0);
    } else introduced = true;
  }
  ticker.wake();
});
let rs = 0; addEventListener('resize', () => { cancelAnimationFrame(rs); rs = requestAnimationFrame(() => { develop(); if (!gl) return; if (root.clientWidth !== area.w || innerHeight > area.h) { anchor(true); print(); } ticker.wake(); }); });
window.__lab = { step: ticker.step, toggle: (id) => toggle(rows.find((r) => r.el.id === id)), drop, stir, turnDay, rows, get state() { return { steps: steps.length, box, hold: !!hold, turn: !!turn, full, moving: moving?.el.id, introduced, area, page }; } };
