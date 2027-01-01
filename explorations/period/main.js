// There is one period on this page. It is thousands of grains packed into a dot, and it is always at the
// end of whatever you are looking at. Point at a word and it goes there. Open a job and it pours out into
// a picture. Pick it up and it writes. There is never more ink than what was in the dot.
import { program, themeState, clock } from '../kit/gl.js';
import { icon } from './icons.js';
import { scenes } from './scenes.js';
import noise from '../daylight/noise.js';

const q = new URLSearchParams(location.search);
const root = document.documentElement;
const still = q.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

const small = innerWidth < 720;
const dpr = Math.min(devicePixelRatio || 1, 3);
const PX = Math.max(2, Math.round((small ? 1 : 1.5) * dpr)); // one grain, in screen pixels
const N = small ? 9000 : 14000;

// ---- the ink -------------------------------------------------------------------------------------------
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const X = new Float32Array(N), Y = new Float32Array(N); //  where each grain is, in page coordinates
const SX = new Float32Array(N), SY = new Float32Array(N); // its seat in the picture
const OX = new Float32Array(N), OY = new Float32Array(N); // its place in the dot, a unit disc
const LAG = new Float32Array(N), U = new Float32Array(N), SIDE = new Float32Array(N), K = new Float32Array(N), TONE = new Uint8Array(N), JUMP = new Uint8Array(N);
for (let i = 0; i < N; i++) {
  const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
  OX[i] = Math.cos(a) * r; OY[i] = Math.sin(a) * r;
  LAG[i] = rnd() < .955 ? rnd() * .045 : .05 + .95 * rnd() ** 1.15; // nearly all of it keeps up, a pinch trails behind
  U[i] = (i + .5) / N; SIDE[i] = ((i * .6180339887) % 1) * 2 - 1; // along a line and across it, without a gap or a lump anywhere
  K[i] = 26 + 34 * rnd();
}

// ---- where the period can be ---------------------------------------------------------------------------
const sky = $('.sky'), canvas = $('canvas', sky);
const ends = $$('.end').map((el) => ({ el, mark: $('i', el), stop: 'stop' in el.dataset, icon: el.dataset.icon, art: el.closest('article'), x: 0, y: 0 }));
const home = ends[0], stops = ends.filter((e) => e.stop);
const arts = $$('article').map((el) => ({ el, btn: $('button', el), more: $('.more', el), inner: $('.more > div', el), fig: $('figure', el), h: 0, v: 0, to: 0, end: ends.find((e) => e.art === el && e.stop) }));
let D = 6.5, pool = 0;
// What the dot does to the page it sits on. By day it is wet, and the paper around it drinks a little. By night it is a lamp
const grain = Uint8Array.from(atob(noise), (c) => c.charCodeAt(0));
function soak() {
  const night = theme.now === 'dark', c = Math.min(PX, Math.round(dpr)) / dpr, far = night ? (small ? 74 : 96) : small ? 15 : 18, n = Math.ceil(far / c) * 2, d0 = parseFloat(getComputedStyle(root).getPropertyValue('--d')) / 2, e = document.createElement('canvas'); e.width = e.height = n; const g = e.getContext('2d');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(x + .5 - n / 2, y + .5 - n / 2) * c, t = (grain[(y & 127) * 128 + (x & 127)] + .5) / 256, k = clamp(1 - r / far), d = night ? .5 * k ** 3.2 + .32 * Math.exp(-(r - d0) / 5) : .8 * Math.exp(-Math.max(0, r - d0) / 3.6) * Math.min(1, k * 4);
    if (t < d) { g.fillStyle = INK[theme.now][night ? (t < d * d * .5 ? 1 : t < d * .55 ? 2 : 4) : t < d * .5 ? 1 : 2]; g.fillRect(x, y, 1, 1); }
  }
  pool = n * c; root.style.setProperty('--pool', `url(${e.toDataURL()})`); root.style.setProperty('--pool-size', pool + 'px');
}
function measure() {
  D = parseFloat(getComputedStyle(root).getPropertyValue('--d'));
  for (const e of ends) { const r = e.mark.getBoundingClientRect(), snap = (v) => (Math.round(v * dpr) / dpr - v).toFixed(3) + 'px'; e.x = r.left + scrollX + D * .82; e.y = r.bottom + scrollY - D / 2; e.mark.style.setProperty('--sx', snap(e.x - pool / 2)); e.mark.style.setProperty('--sy', snap(e.y - pool / 2)); }
}

let here = home, cx = 0, cy = 0, vx = 0, vy = 0;
const H = 96, HX = new Float32Array(H), HY = new Float32Array(H), HT = new Float32Array(H); let hp = 0;
const B = 40, BX = new Float32Array(B + 1), BY = new Float32Array(B + 1), BS = new Float32Array(B + 1), LONG = .13;
function remember(t) { hp = (hp + 1) % H; HX[hp] = cx; HY[hp] = cy; HT[hp] = t; }
function recall(t) { // where the dot was, a moment ago
  let k = hp;
  for (let b = 0; b <= B; b++) {
    const at = t - (b / B) * LONG;
    let n = 0;
    while (n++ < H && HT[(k + H - 1) % H] > at && HT[(k + H - 1) % H] <= HT[k]) k = (k + H - 1) % H;
    const j = (k + H - 1) % H, f = HT[k] > HT[j] ? clamp((at - HT[j]) / (HT[k] - HT[j])) : 1;
    BX[b] = HX[j] + (HX[k] - HX[j]) * f; BY[b] = HY[j] + (HY[k] - HY[j]) * f;
    BS[b] = b ? Math.min(7, Math.hypot(BX[b] - BX[b - 1], BY[b] - BY[b - 1]) * .8) : 0; // dust only where it has been moving
  }
}

// ---- pictures ------------------------------------------------------------------------------------------
let pic = null, next = null, a = 0, va = 0, aTo = 0, soft = 0; // a: how much has poured out
const hand = { x: 0, y: 0, on: false, down: false, t: -9 };
const made = new Map();
function picture(key, rect, source, fig) {
  let s = made.get(key);
  if (!s) { s = scenes[key]({ N, SX, SY, TONE, JUMP, rnd, small, grain: PX / dpr, look: () => theme.now }); made.set(key, s); }
  s.place(rect, fig);
  return { key, s, rect, source, far: reach(s, source) };
}
function reach(s, p) { s.step(0, 0, hand); let m = 0; for (let i = 0; i < N; i += 7) { const x = SX[i] - p.x, y = SY[i] - p.y; m = Math.max(m, x * x + y * y); } return m * 1.02; }
function show(p, slow = 6.2) {
  if (pic && a > .3) { soft = 1; pic = p; aTo = 1; wOpen = slow; next = null; } // from one picture straight into the next
  else next = { p, slow };
}
function arrive() { // it only pours out of the word it belongs to
  const s = next.p.source, d = Math.hypot(s.x - cx, s.y - cy), near = still || d < 26;
  if (near && (!pic || still)) { pic = next.p; a = still ? 1 : 0; va = 0; aTo = 1; wOpen = next.slow; next = null; }
}
let wOpen = 6.2;
const hide = () => { aTo = 0; wOpen = pic?.icon ? 26 : 9; next = null; };

// ---- moving --------------------------------------------------------------------------------------------
function go(e) {
  if (!e || (e === here && !pen)) return;
  if (here === e) return;
  const was = here;
  was.el.classList.remove('on');
  here = e;
  if (still) { cx = e.x; cy = e.y; vx = vy = 0; }
  else if (!pen) { const dx = e.x - cx, dy = e.y - cy; vx += -dy * 1.5; vy += dx * 1.5; } // a slight arc, as if thrown
  if (pic?.icon) hide();
  ticker.wake();
}
function rectOf(fig) { const r = fig.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }

let open = null;
function toggle(art, want = open !== art) {
  if (open && (open !== art || !want)) { open.to = 0; open.btn.setAttribute('aria-expanded', 'false'); open.el.classList.remove('open'); }
  if (want) {
    art.to = 1; art.btn.setAttribute('aria-expanded', 'true'); art.el.classList.add('open'); art.more.style.visibility = 'visible';
    open = art; go(art.end); art.end.el.classList.remove('on');
    show(picture(art.fig.dataset.scene, rectOf(art.fig), { x: art.end.x, y: art.end.y }, art.fig));
  } else { open = null; if (pic && !pic.icon) hide(); go(art.end); }
  ticker.wake();
}

// ---- writing with it -----------------------------------------------------------------------------------
let pen = null;
// The ink leaves the dot grain by grain: a slow hand leaves a fat line, a quick one leaves a thin line that breaks up into dots, and
// the dot gets smaller. What is left of it runs back along the line afterwards and picks everything up again
const PWX = small ? 3.7 : 4.8, FULL = (2.1 * PWX) / (PX / dpr) ** 2; // grains to a pixel of line
function penMove(x, y, at = pen.at + 1000 / 60) {
  const p = pen.pts, n = p.length, d = Math.hypot(x - p[n - 4], y - p[n - 3]); pen.x = x; pen.y = y; if (d < 1.5) return;
  const v = d / clamp(at - pen.at, 2, 50); pen.at = at; pen.fast += (clamp((v - .12) / 1.5) - pen.fast) * (1 - Math.exp(-d / 26)); const f = pen.fast, w = PWX * (1.4 - .95 * f ** .7);
  p.push(x, y, p[n - 2] + d * FULL * (1.25 - 1.08 * f ** .6), w);
}
function along(pts, s, out) { // the point at length s, found by bisection
  let lo = 0, hi = pts.length / 4 - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m * 4 + 2] < s) lo = m; else hi = m; }
  const l0 = pts[lo * 4 + 2], l1 = pts[hi * 4 + 2], f = l1 > l0 ? clamp((s - l0) / (l1 - l0)) : 0;
  const a = lo * 4, b = hi * 4, z = a ? a - 4 : a, c = b + 4 < pts.length ? b + 4 : b, g = f * f, h = g * f; out.w = pts[a + 3] + (pts[b + 3] - pts[a + 3]) * f;
  const w0 = (-h + 2 * g - f) / 2, w1 = (3 * h - 5 * g + 2) / 2, w2 = (-3 * h + 4 * g + f) / 2, w3 = (h - g) / 2, d0 = (-3 * g + 4 * f - 1) / 2, d1 = (9 * g - 10 * f) / 2, d2 = (-9 * g + 8 * f + 1) / 2, d3 = (3 * g - 2 * f) / 2; // through every point, and round between them
  out.x = pts[z] * w0 + pts[a] * w1 + pts[b] * w2 + pts[c] * w3; out.y = pts[z + 1] * w0 + pts[a + 1] * w1 + pts[b + 1] * w2 + pts[c + 1] * w3;
  const tx = pts[z] * d0 + pts[a] * d1 + pts[b] * d2 + pts[c] * d3, ty = pts[z + 1] * d0 + pts[a + 1] * d1 + pts[b + 1] * d2 + pts[c + 1] * d3, tl = Math.hypot(tx, ty) || 1; out.nx = -ty / tl; out.ny = tx / tl;
  return out;
}

// ---- one step ------------------------------------------------------------------------------------------
const pt = {}; let quiet = 0;
function update(t, dt) {
  // rows open and close with the same critically damped spring as everything else
  let moving = false;
  for (const r of arts) {
    const goal = r.to ? r.inner.offsetHeight : 0;
    if (r.h === goal && !r.v) continue;
    if (still) { r.h = goal; r.v = 0; } else { const w = 13; r.v += (w * w * (goal - r.h) - 2 * w * r.v) * dt; r.h += r.v * dt; if (Math.abs(goal - r.h) < .3 && Math.abs(r.v) < 4) { r.h = goal; r.v = 0; } }
    r.more.style.height = r.to && r.h === goal ? 'auto' : r.h.toFixed(2) + 'px';
    if (!r.to && !r.h) r.more.style.visibility = '';
    moving = true;
  }
  if (moving) { measure(); if (pic && !pic.icon && open) { Object.assign(pic.rect, rectOf(open.fig)); pic.source.x = open.end.x; pic.source.y = open.end.y; pic.s.place(pic.rect); } }

  // the dot itself
  if (pen && pen.held) { const k = 1 - Math.exp(-dt * 60); const ox = cx, oy = cy; cx += (pen.x - cx) * k; cy += (pen.y - cy) * k; vx = (cx - ox) / dt; vy = (cy - oy) / dt; }
  else if (!pen) { const w = 15.5; vx += (w * w * (here.x - cx) - 2 * w * vx) * dt; vy += (w * w * (here.y - cy) - 2 * w * vy) * dt; cx += vx * dt; cy += vy * dt; }
  remember(t); recall(t);

  if (pen) {
    const L = pen.pts[pen.pts.length - 2];
    if (pen.held) pen.len = L;
    else if ((pen.wait -= dt) < 0) { pen.v += (9000 + L * 5) * dt; pen.len = Math.max(0, pen.len - pen.v * dt); const o = along(pen.pts, pen.len, {}); cx = o.x; cy = o.y; if (pen.len < 20) { cx = home.x; cy = home.y; vx = vy = 0; for (let i = 0; i < 40; i++) remember(t); recall(t); pen = null; } }
  }

  if (next) arrive();
  // how much has poured out
  if (pic) {
    if (still) { a = aTo; va = 0; } else { va += (wOpen * wOpen * (aTo - a) - 2 * wOpen * va) * dt; a += va * dt; if (Math.abs(aTo - a) < .0004 && Math.abs(va) < .004) { a = aTo; va = 0; } a = clamp(a); }
    if (!a && !aTo) pic = null;
  }
  soft = soft > .001 ? soft * Math.exp(-dt * 3.2) : 0;
  const seen = pic && (pic.icon || intro || (pic.rect.y < scrollY + innerHeight && pic.rect.y + pic.rect.h > scrollY));
  const busy = pic ? pic.s.step(t, seen ? dt : 1e-4, hand) && seen : false;

  // every grain
  const R = D / 2 - PX / dpr / 2 + .12, sp = Math.hypot(vx, vy), thin = 1 / (1 + sp * .00055);
  const qx = pic ? pic.source.x : 0, qy = pic ? pic.source.y : 0, A = pic ? pic.far * (1 - a) : 0;
  const L = pen ? pen.len : 0, all = pen ? pen.pts[pen.pts.length - 2] : 0, used = Math.min(N, all), each = used ? all / used : 1, left = pen ? Math.sqrt(Math.max(0, 1 - L / each / N)) : 1, tip = pen ? { x: cx, y: cy } : null;
  let far = 0;
  for (let i = 0; i < N; i++) {
    let x, y, out = false;
    if (pic) {
      const dx = SX[i] - qx, dy = SY[i] - qy, d2 = dx * dx + dy * dy, r2 = d2 - A;
      if (r2 > 0) { const f = Math.sqrt(r2 / d2); x = qx + dx * f; y = qy + dy * f; out = true; }
    }
    if (!out) {
      if (pen && i < used && i * each < L) {
        along(pen.pts, i * each, pt); const o = SIDE[i] * Math.max(0, pt.w * .5 - PX / dpr * .4); x = pt.x + pt.nx * o; y = pt.y + pt.ny * o;
      } else if (pen) { const s = Math.max(R * left, .6); x = tip.x + OX[i] * s; y = tip.y + OY[i] * s; } else {
        const l = LAG[i] * B, b = l | 0, f = l - b, n = b < B ? b + 1 : B, s = R * (1 - (1 - thin) * (.35 + .65 * LAG[i])) + LAG[i] * BS[b];
        x = BX[b] + (BX[n] - BX[b]) * f + OX[i] * s; y = BY[b] + (BY[n] - BY[b]) * f + OY[i] * s;
      }
    }
    if (JUMP[i]) { JUMP[i] = 0; X[i] = x; Y[i] = y; continue; }
    const k = still ? 1 : 1 - Math.exp(-dt * (soft ? K[i] + (5 + 9 * LAG[i] - K[i]) * soft : pen ? 90 : intro ? 46 : K[i] * (pic?.icon ? 2.4 : out || pic ? 1 : 3)));
    x -= X[i]; y -= Y[i]; X[i] += x * k; Y[i] += y * k;
    const m = Math.abs(x) + Math.abs(y); if (m > far) far = m;
  }

  const rest = !next && !pen && !moving && !busy && far < .25 && sp < 2 && Math.abs(here.x - cx) + Math.abs(here.y - cy) < .1 && (!pic || (a === aTo && a === 1));
  quiet = rest ? quiet + 1 : 0;
  // an icon unfolds when the dot has arrived at a link
  if (!pic && !next && here.icon && Math.hypot(here.x - cx, here.y - cy) < 16) { const s = { x: here.x, y: here.y }; const p = picture('icon', { x: here.x, y: here.y, d: D, name: here.icon }, s); p.icon = true; show(p, 19); }
  return quiet < 3;
}

// ---- drawing -------------------------------------------------------------------------------------------
const gl = q.has('nogl') ? null : canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
const ctx = gl ? null : canvas.getContext('2d');
let prog, buf, data = new Float32Array(N * 3);
if (gl) {
  prog = program(gl, `#version 300 es
precision mediump float;
uniform vec3 uInk[4]; flat in int vTone; out vec4 o;
void main(){ o = vec4(uInk[vTone], 1.); }`, `#version 300 es
in vec3 a; uniform vec2 uRes, uFrom; uniform float uDpr, uPx; flat out int vTone;
void main(){
  vec2 p = (a.xy - uFrom) * uDpr; float h = uPx * .5;
  p = floor(p - h + .5) + h;
  gl_Position = vec4(p.x / uRes.x * 2. - 1., 1. - p.y / uRes.y * 2., 0., 1.);
  gl_PointSize = uPx; vTone = int(a.z);
}`, 'ink');
  buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  const loc = gl.getAttribLocation(prog.p, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
  gl.useProgram(prog.p);
}
const INK = { light: ['#1c43ff', '#6e88ff', '#b3bfff', '#1a1c20'], dark: ['#ffb21c', '#c08318', '#7a5518', '#eceae5', '#3d2f18'] };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
let area = { x: 0, y: 0, w: 0, h: 0 }, clean = true;
function frame(x, y, w, h) {
  w = Math.min(w, root.clientWidth - x); h = Math.min(h, Math.max(document.body.scrollHeight, innerHeight) - y);
  if (w !== area.w || h !== area.h) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; }
  area = { x, y, w, h };
  canvas.style.transform = `translate(${x}px,${y}px)`;
}
function anchor() { // keep the sheet of glass around what is on screen; it scrolls with the page in between
  const top = scrollY, pad = Math.round(innerHeight * .3);
  const full = intro || pen;
  const w = full || small ? root.clientWidth : Math.min(root.clientWidth, 1040), x = Math.round((root.clientWidth - w) / 2);
  const h = innerHeight + pad * 2;
  if (w !== area.w || top < area.y || top + innerHeight > area.y + area.h) frame(x, Math.max(0, top - pad), w, h);
}
function paint() {
  anchor();
  const px = pic?.icon && a > .5 ? Math.max(1, Math.round(dpr * .5)) : PX, tail = pen || Math.hypot(vx, vy) > 260;
  for (let i = 0, j = 0; i < N; i++) { data[j++] = X[i]; data[j++] = Y[i]; data[j++] = pic && a > .02 ? TONE[i] : tail && !pen ? (LAG[i] > .42 ? 2 : LAG[i] > .05 ? 1 : 0) : 0; }
  if (gl) {
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(prog.u.uRes, canvas.width, canvas.height); gl.uniform2f(prog.u.uFrom, area.x, area.y); gl.uniform1f(prog.u.uDpr, dpr); gl.uniform1f(prog.u.uPx, px);
    gl.uniform3fv(prog.u.uInk, INK[theme.now].slice(0, 4).flatMap(rgb));
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); gl.drawArrays(gl.POINTS, 0, N);
  } else {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    INK[theme.now].forEach((c, t) => { ctx.fillStyle = c; for (let j = 0; j < data.length; j += 3) if (data[j + 2] === t) ctx.fillRect(Math.round((data[j] - area.x) * dpr - px / 2), Math.round((data[j + 1] - area.y) * dpr - px / 2), px, px); });
  }
  clean = false;
}
function wipe() { if (clean) return; clean = true; if (gl) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } else ctx.clearRect(0, 0, canvas.width, canvas.height); }

let intro = false;
const ticker = clock((t, dt) => {
  const n = dt > 1 / 70 ? 2 : 1; let go = true;
  for (let i = 0; i < n; i++) go = update(t - dt + (dt * (i + 1)) / n, dt / n);
  if (intro && a < .0006) { intro = false; }
  const asDot = !go && !pic && !pen;
  if (asDot) { here.el.classList.add('on'); wipe(); } else { here.el.classList.remove('on'); paint(); }
  return go;
}, true);

// ---- eyes and hands ------------------------------------------------------------------------------------
let theme = themeState((now) => { soak(); measure(); if (pic?.s.look) { pic.s.look(now); soft = .8; } if (!clean) { paint(); ticker.wake(); } });
if (q.get('look')) theme.set(q.get('look'));
$('.look').addEventListener('click', () => theme.toggle());

const endOf = (t) => { const el = t.closest?.('.end, article button, header p a'); if (!el) return null; if (el.hash) return arts.find((r) => '#' + r.el.id === el.hash)?.end; return ends.find((e) => e.el === (el.matches('.end') ? el : $('.end', el))); };
addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && !pen && !(open && endOf(e.target)?.art === open.el)) { const s = endOf(e.target); if (s && !open) go(s); } });
addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible') && !open && !pen) go(endOf(e.target)); });
addEventListener('pointerdown', (e) => {
  hand.x = e.pageX; hand.y = e.pageY; hand.down = true; hand.on = true;
  const s = endOf(e.target); if (s && !open && !pen) go(s);
});
addEventListener('pointermove', (e) => { hand.x = e.pageX; hand.y = e.pageY; hand.on = true; if (pic && !pic.icon && pic.s.near?.(hand)) ticker.wake(); });
const off = () => { hand.down = false; hand.on = false; }; addEventListener('pointerup', (e) => { hand.down = false; if (e.pointerType !== 'mouse') hand.on = false; }); addEventListener('pointercancel', off); document.addEventListener('pointerleave', off);
for (const r of arts) { r.btn.addEventListener('click', () => toggle(r)); r.fig.addEventListener('click', () => { if (pic?.s.press) { pic.s.press(); ticker.wake(); } }); }
$$('header p a').forEach((l) => l.addEventListener('click', (e) => { e.preventDefault(); const r = arts.find((x) => '#' + x.el.id === l.hash); toggle(r, true); r.el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' }); }));

// the period follows your reading
function spy() {
  if (pen || open) return;
  const max = Math.max(1, document.body.scrollHeight - innerHeight), p = clamp(scrollY / max), line = scrollY + innerHeight * (.14 + .78 * p);
  let best = home, d = 1e9; for (const s of stops) { const m = Math.abs(s.y - line); if (m < d) { d = m; best = s; } }
  go(best);
}
addEventListener('scroll', () => { if (matchMedia('(hover: none)').matches || q.has('spy')) spy(); if (!clean) ticker.wake(); }, { passive: true });

// pick it up
const grip = document.createElement('button');
grip.className = 'grip'; grip.setAttribute('aria-label', 'Pick up the period and draw'); home.el.append(grip);
grip.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); start(e.pageX, e.pageY, e.timeStamp); grip.setPointerCapture?.(e.pointerId); });
grip.addEventListener('pointermove', (e) => { if (pen?.held) for (const c of e.getCoalescedEvents?.() || [e]) penMove(c.pageX ?? e.pageX, c.pageY ?? e.pageY, c.timeStamp || e.timeStamp); });
const drop = () => { if (pen?.held) { pen.held = false; pen.wait = pen.len > 30 * FULL ? .9 : 0; pen.v = 0; } };
grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop);
function start(x, y, at = 0) { go(home); pen = { pts: [home.x, home.y, 0, PWX], x, y, at, fast: 0, held: true, len: 0 }; cx = home.x; cy = home.y; penMove(x, y); ticker.wake(); }

// ---- begin ---------------------------------------------------------------------------------------------
document.fonts.ready.then(() => {
  soak(); measure(); cx = home.x; cy = home.y; for (let i = 0; i < H; i++) { HT[i] = -1 + i / 1000; HX[i] = cx; HY[i] = cy; } hp = H - 1;
  X.fill(cx); Y.fill(cy);
  if (!still && !q.has('calm')) { // the page starts as dotted paper, and all of it runs into the period
    intro = true;
    const p = picture('paper', { x: 0, y: scrollY, w: root.clientWidth, h: innerHeight }, { x: home.x, y: home.y });
    pic = p; a = 1; aTo = 1; for (let i = 0; i < N; i++) { X[i] = SX[i]; Y[i] = SY[i]; }
    setTimeout(() => { if (!ticker.manual) pour(); }, 260);
  } else home.el.classList.add('on');
  root.dataset.ready = '1'; ticker.wake(); if (ticker.manual && !intro) { update(0, 1 / 60); }
  if (intro) paint();
});
const pour = () => { aTo = 0; wOpen = 4.1; ticker.wake(); };
let resized = 0;
addEventListener('resize', () => { cancelAnimationFrame(resized); resized = requestAnimationFrame(() => { measure(); if (open && pic) { Object.assign(pic.rect, rectOf(open.fig)); pic.s.place(pic.rect); pic.far = reach(pic.s, pic.source); } ticker.wake(); }); });

window.__lab = { step: ticker.step, pour, go: (n) => go(ends[n]), ends, toggle: (id) => toggle(arts.find((r) => r.el.id === id)), hand, start, move: penMove, drop, X, Y, get pen() { return pen; }, get state() { return { a, aTo, cx, cy, quiet, open: open?.el.id, pen: !!pen, n: N, PX }; } };
