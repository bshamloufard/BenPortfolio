// The page is a sheet of paper lying on cast iron. Your finger is the lead. What you see is only ever
// graphite caught on the tooth of the paper: how much a stroke left, times how hard the iron pushes back.
import { program, themeState, clock, bind, target, draw } from '../kit/gl.js';
import { drawPlate, COVERS } from './plates.js';
import frag from './paper.glsl';
import bake from './bake.glsl';

const q = new URLSearchParams(location.search), root = document.documentElement;
const still = q.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const small = innerWidth < 720, dpr = Math.min(devicePixelRatio || 1, 3);
let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ---- the paper: noise with a fixed grain size, then levelled so that every height is equally common ---------
function tooth() {
  const n = 512, a = new Float32Array(n * n), s1 = .25 * dpr + .18, s2 = s1 * 1.9;
  for (let i = 0; i < a.length; i++) a[i] = rnd() - .5;
  const blur = (src, s) => { const k = Math.ceil(s * 3), w = []; let sum = 0; for (let i = -k; i <= k; i++) sum += w[i + k] = Math.exp(-i * i / (2 * s * s)); let from = src;
    for (const [dx, dy] of [[1, 0], [0, 1]]) { const to = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0; for (let i = -k; i <= k; i++) v += from[((y + dy * i) & 511) * n + ((x + dx * i) & 511)] * w[i + k]; to[y * n + x] = v / sum; } from = to; } return from; };
  const f = blur(a, s1), g = blur(a, s2), o = new Uint8Array(n * n), B = 4096, hist = new Uint32Array(B); let lo = 1e9, hi = -1e9;
  for (let i = 0; i < a.length; i++) { a[i] = f[i] - g[i]; if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; }
  const bin = (v) => Math.min(B - 1, ((v - lo) / (hi - lo) * B) | 0); for (const v of a) hist[bin(v)]++;
  for (let i = 1; i < B; i++) hist[i] += hist[i - 1];
  for (let i = 0; i < a.length; i++) o[i] = Math.min(255, (hist[bin(a[i])] / a.length) * 256);
  return o;
}

// ---- covers ------------------------------------------------------------------------------------------------
const plates = $$('.plate').map((el) => ({ el, kind: el.dataset.plate, art: el.closest('article'), more: el.closest('.more'), x: 0, y: 0, R: 0, pad: el.classList.contains('coin') ? 9 : 34, size: 0, laid: null, dirty: null, turn: new Float32Array(6), w: 0, tex: null, lay: null, hand: null, seen: false }));
function measure() { for (const p of plates) { const r = p.el.getBoundingClientRect(); p.x = r.left + scrollX + r.width / 2; p.y = r.top + scrollY + r.height / 2; p.on = r.height > 10 && (!p.art || p.art.classList.contains('open') || p.closing > 0); } }
function make(p) { // the iron is only cast when someone wants to see it
  if (p.laid) return; const r = p.el.getBoundingClientRect(); p.R = Math.round(r.width / 2); p.size = (p.R + p.pad) * 2; p.laid = new Float32Array(p.size * p.size); p.bytes = new Uint8Array(p.size * p.size * 2).fill(0); for (let i = 1; i < p.bytes.length; i += 2) p.bytes[i] = 128; p.dirty = null;
  if (!gl) return;
  const c = drawPlate(p.kind, p.R, p.pad < 20 ? 4 : Math.min(dpr, small ? 3 : 2), p.pad, '"Geist", sans-serif');
  const raw = gl.createTexture(), n = c.width; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, raw); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const iron = target(gl, n, n, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR }); p.tex = iron.tex;
  gl.disable(gl.SCISSOR_TEST); gl.useProgram(baker.p); bind(gl, 0, raw, baker.u.uPlate); gl.uniform1f(baker.u.uN, n); draw(gl, iron.fbo, n, n); gl.deleteTexture(raw); gl.deleteFramebuffer(iron.fbo); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  p.lay = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, p.lay); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, p.size, p.size, 0, gl.RG, gl.UNSIGNED_BYTE, p.bytes);
  for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
}

// ---- strokes -----------------------------------------------------------------------------------------------
const lead = new Float32Array(256); for (let i = 0, v = .8; i < 256; i++) { v += (.1 + 1.25 * rnd() - v) * .7; lead[i] = Math.min(1.15, v); } // no lead is perfectly even
function dab(p, x, y, c, s, W, k, off) { // the side of a pencil lead: wide across the stroke, thin along it
  const n = p.size, m = Math.ceil(W / 2 + 3), X0 = Math.max(0, (x - m) | 0), X1 = Math.min(n - 1, (x + m) | 0), Y0 = Math.max(0, (y - m) | 0), Y1 = Math.min(n - 1, (y + m) | 0), A = p.laid, hw = W / 2, way = Math.round((Math.atan(s / (c || 1e-6)) / Math.PI + .5) * 255); // which way the lead went, upright being the seam
  for (let iy = Y0; iy <= Y1; iy++) for (let ix = X0; ix <= X1; ix++) {
    const dx = ix + .5 - x, dy = iy + .5 - y, al = dx * c + dy * s; if (al > 2.6 || al < -2.6) continue;
    const ac = dy * c - dx * s, e = hw - Math.abs(ac); if (e <= 0) continue;
    const i = iy * n + ix, f = (ac + 64 + off) * .95, j = f | 0, g = lead[j & 255] + (lead[(j + 1) & 255] - lead[j & 255]) * (f - j);
    const v = k * (1 - al * al / 6.8) * (e < 7 ? e / 7 : 1) * g; A[i] += (1 - A[i]) * v; if (v > .03) p.bytes[i * 2 + 1] = way;
  }
  const d = p.dirty; if (!d) p.dirty = [X0, Y0, X1, Y1]; else { if (X0 < d[0]) d[0] = X0; if (Y0 < d[1]) d[1] = Y0; if (X1 > d[2]) d[2] = X1; if (Y1 > d[3]) d[3] = Y1; }
}
function rub(p, x0, y0, x1, y1, W, press, off = 0) { // page coordinates
  const o = p.size / 2, L = Math.hypot(x1 - x0, y1 - y0); if (L < .01) return; const c = (x1 - x0) / L, s = (y1 - y0) / L, n = Math.max(1, Math.ceil(L / 2));
  for (let i = 1; i <= n; i++) { const f = i / n; dab(p, x0 + (x1 - x0) * f - p.x + o, y0 + (y1 - y0) * f - p.y + o, c, s, W, Math.min(.9, press * (L / n) * .24), off); }
}

// a hand that does it for you: quick strokes back and forth, each a little different
function hand(p, { angle = -.42, step = 15, W = 30, press = () => 1, speed = 9500, reach = 1, from = -1, to = 1 }) {
  const c = Math.cos(angle), s = Math.sin(angle), R = p.R, path = []; let side = -1;
  for (let v = from * R; v <= to * R; v += step * (.8 + .4 * rnd())) {
    const half = typeof reach === 'function' ? reach(v / R) * R : Math.sqrt(Math.max(0, R * R - v * v)) * reach; if (half < 10) continue;
    const k = press(v / R); if (k <= .02) continue;
    const o = p.pad * .6, a = side * (half + (.2 + rnd()) * o), b = -side * (half + (.2 + rnd()) * o), w = (rnd() - .5) * o * .4;
    path.push({ x: a * c - v * s, y: a * s + v * c, k: 0 }, { x: b * c - (v + w) * s, y: b * s + (v + w) * c, k }); side = -side;
  }
  return { path, i: 0, u: 0, W, speed, off: rnd() * 90 };
}
function move(p, h, dt) { // along the path, slow at the turns and quick in between
  let left = dt;
  while (left > 1e-6 && h.i < h.path.length - 1) {
    const a = h.path[h.i], b = h.path[h.i + 1], L = Math.hypot(b.x - a.x, b.y - a.y), T = Math.max(.012, L / h.speed), u0 = h.u, u1 = Math.min(1, u0 + left / T), e = (u) => .5 - .5 * Math.cos(Math.PI * u);
    if (b.k) { const E0 = e(u0), E1 = e(u1), n = Math.max(1, Math.ceil((E1 - E0) * L / 26)); for (let i = 0; i < n; i++) { const f0 = E0 + (E1 - E0) * i / n, f1 = E0 + (E1 - E0) * (i + 1) / n, m = (f0 + f1) / 2; rub(p, p.x + a.x + (b.x - a.x) * f0, p.y + a.y + (b.y - a.y) * f0, p.x + a.x + (b.x - a.x) * f1, p.y + a.y + (b.y - a.y) * f1, h.W, b.k * (.55 + .45 * Math.sin(Math.PI * clamp(m * 1.1 - .05))), h.off); } }
    left -= (u1 - u0) * T; h.u = u1; if (u1 >= 1) { h.i++; h.u = 0; h.off = rnd() * 90; }
  }
  return h.i < h.path.length - 1;
}

// ---- drawing -----------------------------------------------------------------------------------------------
const canvas = $('.sky canvas'), gl = q.has('nogl') ? null : canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
const TONES = { light: ['#a7a9ae', '#63666d', '#26282d'], dark: ['#6d4c17', '#c48a26', '#ffd98c'] };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
let prog, baker, grain;
if (gl) {
  prog = program(gl, frag, `#version 300 es
uniform vec2 uRes, uAt; uniform float uSize, uDpr; out vec2 vP;
void main(){ vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1) - .5; vP = k * uSize; vec2 p = (uAt + vP) * uDpr; gl_Position = vec4(p.x / uRes.x * 2. - 1., 1. - p.y / uRes.y * 2., 0., 1.); }`, 'paper');
  baker = program(gl, bake, undefined, 'bake');
  grain = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, grain); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 512, 512, 0, gl.RED, gl.UNSIGNED_BYTE, tooth());
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
}
let area = { x: 0, y: 0, w: 0, h: 0 }, all = true; // all: repaint everything, not just the spot under the finger
function anchor() {
  const pad = Math.round(innerHeight * .3), w = root.clientWidth, h = innerHeight + pad * 2, top = scrollY;
  if (w === area.w && top >= area.y && top + innerHeight <= area.y + area.h) return;
  const y = Math.max(0, Math.min(top - pad, document.body.scrollHeight - 10)), H = Math.min(h, Math.max(document.body.scrollHeight, innerHeight) - y);
  if (w !== area.w || H !== area.h) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(H * dpr); canvas.style.width = w + 'px'; canvas.style.height = H + 'px'; }
  area = { x: 0, y, w, h: H }; canvas.style.transform = `translate(0,${y}px)`; all = true;
}
function flat(p) {
  const k = Math.min(2, dpr), n = Math.round(p.size * k), c = drawPlate(p.kind, p.R, k, p.pad, '"Geist", sans-serif'), d = c.getContext('2d').getImageData(0, 0, n, n).data, e = document.createElement('canvas'); e.width = e.height = n; e.className = 'flat'; e.style.cssText = `width:${p.size}px;height:${p.size}px;left:${-p.pad}px;top:${-p.pad}px`;
  const x = e.getContext('2d'), o = x.createImageData(n, n), T = flat.T ||= tooth(), tone = TONES[theme.now].map((h) => rgb(h).map((v) => v * 255)), H = (X, Y) => { const i = (clamp(Y, 0, n - 1) * n + clamp(X, 0, n - 1)) * 4; return d[i + 1] > 127 ? d[i] : d[i + 2]; };
  for (let Y = 0, i = 0; Y < n; Y++) for (let X = 0; X < n; X++, i += 4) { const a = p.laid[((Y / k) | 0) * p.size + ((X / k) | 0)]; if (a < .01) continue; const h = H(X, Y) / 255, b = (H(X - 4, Y) + H(X + 4, Y) + H(X, Y - 4) + H(X, Y + 4)) / 1020, q = a * clamp(.13 + .87 * h + .75 * (h - b), .025, 1.1), t = T[(Y & 511) * 512 + (X & 511)] / 255; if (t > q) continue; const u = tone[t < q * q ? 2 : t / q < .34 + q * .62 ? 1 : 0]; o.data[i] = u[0]; o.data[i + 1] = u[1]; o.data[i + 2] = u[2]; o.data[i + 3] = 255; }
  x.putImageData(o, 0, 0); p.el.querySelector('.flat')?.remove(); p.el.append(e);
}
const light = { x: innerWidth * .3, y: 120, tx: innerWidth * .3, ty: 120 };
function paint() {
  if (!gl) { for (const p of plates) if (p.laid && (all || (p.dirty && !p.hand))) { p.dirty = null; flat(p); } all = false; return; } anchor();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.useProgram(prog.p); gl.enable(gl.SCISSOR_TEST);
  gl.uniform2f(prog.u.uRes, canvas.width, canvas.height); gl.uniform1f(prog.u.uDpr, dpr); gl.uniform1f(prog.u.uNight, theme.now === 'dark' ? 1 : 0); gl.uniform3fv(prog.u.uTone, TONES[theme.now].flatMap(rgb)); bind(gl, 2, grain, prog.u.uTooth);
  if (all) { gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST); }
  const seen = plates.filter((p) => p.tex && p.on && p.y + p.R + p.pad > area.y && p.y - p.R - p.pad < area.y + area.h), spots = all ? [[0, 0, area.w, area.h]] : [];
  const box = (p, a = 0, b = 0, c = p.size - 1, d = p.size - 1) => { const l = p.x - p.size / 2, t = p.y - p.size / 2 - area.y; return [l + a - 1, t + b - 1, l + c + 2, t + d + 2]; };
  for (const p of seen) { // what the lead has left since the last frame
    if (!p.dirty) { if (p.w && !all) spots.push(box(p)); continue; } const n = p.size, [a, b, c, d] = p.dirty; p.dirty = null; if (!all) spots.push(p.w ? box(p) : box(p, a, b, c, d));
    for (let y = b; y <= d; y++) for (let x = a, i = y * n + a; x <= c; x++, i++) p.bytes[i * 2] = p.laid[i] * 255;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, p.lay); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, n); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, a); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, b);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, a, b, c - a + 1, d - b + 1, gl.RG, gl.UNSIGNED_BYTE, p.bytes); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }
  const cut = ([a, b, c, d]) => { const X = Math.max(0, Math.floor(a * dpr)), Y = Math.max(0, Math.floor(canvas.height - d * dpr)), W = Math.ceil(c * dpr) - X, H = Math.ceil(canvas.height - b * dpr) - Y; if (W <= 0 || H <= 0) return false; gl.scissor(X, Y, W, H); return true; };
  for (const s of spots) {
    if (!all) { if (!cut(s)) continue; gl.clear(gl.COLOR_BUFFER_BIT); }
    for (const p of seen) { // covers may lie close together, so a spot is repainted with everything that touches it
      const r = box(p).map((v, i) => (i < 2 ? Math.max(v, s[i]) : Math.min(v, s[i]))), n = p.size;
      if (p.art) { const m = p.more.getBoundingClientRect(), t = m.top + scrollY - area.y; r[1] = Math.max(r[1], t); r[3] = Math.min(r[3], t + m.height); } // an opening row uncovers its cover
      if (r[2] <= r[0] || r[3] <= r[1] || !cut(r)) continue;
      bind(gl, 0, p.tex, prog.u.uIron); bind(gl, 1, p.lay, prog.u.uLaid);
      gl.uniform2f(prog.u.uAt, p.x - area.x, p.y - area.y); gl.uniform1f(prog.u.uSize, n); gl.uniform1f(prog.u.uR, p.R);
      gl.uniform2f(prog.u.uFrom, Math.round(-(p.x - area.x) * dpr) & 511, Math.round((p.y - area.y) * dpr - canvas.height) & 511); // the grain belongs to the paper under this cover
      const rings = COVERS[p.kind].rings; gl.uniform1fv(prog.u.uRing, [...Array(6)].map((_, i) => rings[i] ?? 9)); gl.uniform2fv(prog.u.uTurn, [...p.turn].flatMap((v) => [Math.cos(v), Math.sin(v)])); gl.uniform2f(prog.u.uLight, light.x - p.x, light.y - p.y);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  all = false;
}

// ---- time --------------------------------------------------------------------------------------------------
const WAY = [1, -.72, .5, -.36, .26, -.18]; let busyUntil = 0;
const ticker = clock((t, dt) => {
  let live = t < busyUntil; if (live) { measure(); all = true; }
  for (const p of plates) {
    if (!p.laid) continue;
    if (p.then) { live = true; if ((p.wait -= dt) <= 0) { p.hand = p.then(); p.then = null; } }
    if (p.hand) { if (still) { while (move(p, p.hand, 1)); p.hand = null; } else if (!move(p, p.hand, dt)) p.hand = null; live = true; }
    if (Math.abs(p.w) > .004) { const n = COVERS[p.kind].rings.length; for (let i = 0; i < 6; i++) p.turn[i] += p.w * (n > 1 ? WAY[i] : 1) * dt; p.w *= Math.exp(-dt * .85); if (p.on) live = true; } else p.w = 0;
    if (p.dirty) live = true;
  }
  const k = 1 - Math.exp(-dt * 14), dx = light.tx - light.x, dy = light.ty - light.y; light.x += dx * k; light.y += dy * k; if (theme.now === 'dark' && Math.abs(dx) + Math.abs(dy) > .5) live = all = true;
  paint(); return live;
});
let theme = themeState(() => { all = true; ticker.wake(); }); if (q.get('look')) theme.set(q.get('look'));
$('.look').addEventListener('click', () => theme.toggle());

// ---- fingers -----------------------------------------------------------------------------------------------
const last = new Map();
function press(e, type) {
  const p = plates.find((v) => v.on && v.laid && Math.hypot(e.pageX - v.x, e.pageY - v.y) < v.R + v.pad - 4), id = e.pointerId, was = last.get(id);
  light.tx = e.pageX; light.ty = e.pageY;
  if (type === 'up') { last.delete(id); return; }
  if (p) {
    const from = was && was.p === p ? was : { x: e.pageX - .8, y: e.pageY - .5 }, d = Math.hypot(e.pageX - from.x, e.pageY - from.y), down = e.buttons || e.pointerType !== 'mouse';
    if (was || type === 'down') { rub(p, from.x, from.y, e.pageX, e.pageY, p.pad < 20 ? 14 : down ? 34 : 26, (down ? 1.25 : .62) * clamp(1.25 - d / 130, .5, 1), was?.off || 0); const rx = e.pageX - p.x, ry = e.pageY - p.y, sec = Math.max(4, e.timeStamp - (was?.t ?? 0)) / 1000, turn = clamp((rx * (e.pageY - from.y) - ry * (e.pageX - from.x)) / (rx * rx + ry * ry + 500) / sec, -22, 22); if (type !== 'down' && COVERS[p.kind].rings.length) p.w += (turn - p.w) * (1 - Math.exp(-d / p.R * (down ? 1.5 : .3))); }
    last.set(id, { p, x: e.pageX, y: e.pageY, t: e.timeStamp, off: was?.off || rnd() * 90 });
  } else last.set(id, { p: null, x: e.pageX, y: e.pageY });
  if (p || theme.now === 'dark') ticker.wake();
}
addEventListener('pointerdown', (e) => press(e, 'down'));
addEventListener('pointermove', (e) => { const all = e.getCoalescedEvents?.(); if (all?.length > 1) for (const c of all) press(c.pageX === undefined ? e : c, 'move'); else press(e, 'move'); });
addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') press(e, 'up'); }); addEventListener('pointercancel', (e) => press(e, 'up'));
addEventListener('scroll', () => { if (theme.now === 'dark' && matchMedia('(hover: none)').matches) { light.tx = innerWidth * .8; light.ty = scrollY * 2.2 - 60; ticker.wake(); } const y = area.y; anchor(); if (area.y !== y || !small) { all = true; measure(); paint(); } }, { passive: true });

function toggle(art, want = !art.classList.contains('open')) {
  for (const o of $$('article.open')) if (o !== art || !want) { o.classList.remove('open'); $('button', o).setAttribute('aria-expanded', 'false'); const p = plates.find((v) => v.art === o); p.closing = 1; setTimeout(() => { p.closing = 0; measure(); ticker.wake(); }, 460); }
  art.classList.toggle('open', want); $('button', art).setAttribute('aria-expanded', want);
  if (want) { const p = plates.find((v) => v.art === art); measure(); make(p); if (!p.seen) { p.seen = true; p.hand = hand(p, { step: 13, W: 30, press: () => 1.15 }); p.w = still ? 0 : 1.5; } }
  busyUntil = ticker.t + .55; ticker.wake();
}
for (const a of $$('article')) $('button', a).addEventListener('click', () => toggle(a));

// ---- begin -------------------------------------------------------------------------------------------------
document.fonts.load('500 20px Geist').then(() => document.fonts.ready).then(() => {
  measure(); const p = plates[0]; make(p); measure();
  // the name is the first thing that shows through, and a little of what is around it
  const a = hand(p, { angle: -.06, step: 11, W: 34, from: -.19, to: .2, reach: () => .9, press: () => 1.5 });
  const b = hand(p, { angle: -.42, step: 21, W: 26, press: (v) => .3 * Math.exp(-((v / .5) ** 2)) }); a.path.push(...b.path); p.hand = a; p.w = still ? 0 : 1.1;
  const coins = plates.filter((v) => v.pad < 20); coins.forEach((v, i) => { make(v); v.wait = still || q.has('calm') ? 0 : .55 + i * .09; v.then = () => hand(v, { angle: -.42, step: 4, W: 12, speed: 1700, press: () => 1.5 }); });
  root.dataset.ready = '1'; if (q.has('calm')) { while (move(p, p.hand, 1)); p.hand = null; p.w = 0; for (const v of coins) { v.hand = v.then(); v.then = null; while (move(v, v.hand, 1)); v.hand = null; } }
  ticker.wake(); if (ticker.manual) paint();
});
let rs = 0; addEventListener('resize', () => { cancelAnimationFrame(rs); rs = requestAnimationFrame(() => { area.w = 0; all = true; measure(); ticker.wake(); paint(); }); });
window.__lab = { step: ticker.step, toggle: (id) => toggle(document.getElementById(id)), press, plates, hand, get state() { return { w: plates.map((p) => +p.w.toFixed(3)) }; } };
