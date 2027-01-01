// The name is mounted a little way off the wall, like the letters of a sign, and the light is real. There is one sun, the dot
// in the corner, and every dot on the wall looks towards it and asks whether something is in the way. Pick it up and the
// letters come forward to meet it. Tap it and it sets.
import { program, themeState, clock, bind, target, draw, paintText } from '../kit/gl.js';
import noise from './noise.js';
import solidGl from './solid.glsl';
import reachGl from './reach.glsl';
import wallGl from './wall.glsl';
import { relief } from './relief.js';

const q = new URLSearchParams(location.search), root = document.documentElement;
const still = q.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), mix = (a, b, k) => a + (b - a) * k, ease = (x) => 1 - (1 - clamp(x)) ** 3;
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const dpr = devicePixelRatio || 1, DOT = +q.get('dot') || (dpr >= 1.5 ? 2 : 1), Q = dpr / DOT; // one dot is DOT x DOT pixels of the screen, and there are Q of them in a css pixel
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const DAY = ['#f5f4f0', '#d3d8e4', '#a3aecb', '#6d7ba6'], NIGHT = ['#0f1115', '#232833', '#3a4252', '#5a3c1d', '#b87424', '#ffc46b'];

// ---- what stands on the wall: how high, and how soft its shadow is. Only the name does, and not by much, until the light is in
// your hand. The rest lies flat: an icon comes up to meet the pointer, and so does a row, which is a slab
const big = innerWidth >= 960;
const blocks = [['h1', big ? 10 : 5.5, 0, big ? 40 : 24], ['nav svg', 0, big ? 30 : 20], ['article button', 0, 22]]
  .flatMap(([s, rest, soft, tall = 0]) => $$(s).map((el) => ({ el, rest, soft, tall, back: tall ? 1 : 0, up: rest, to: rest, slab: el.matches('button'), hand: el.closest('a, button') })));
const pictures = $$('.pins').map((el) => ({ el, kind: el.dataset.scene, art: el.closest('article'), more: el.closest('.more'), open: 0, finger: null, r: null, t: 0 }));
const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; };
function measure() { for (const b of [...blocks, ...pictures]) { Object.assign(b, rect(b.el)); if (b.slab) { b.x -= 14; b.w += 28; b.y += 1; b.h -= 1; } if (b.more) { const m = rect(b.more); b.clip = [m.y, m.y + m.h]; b.on = m.h > 2; } else b.on = true; } }

// ---- drawing -----------------------------------------------------------------------------------------------
const canvas = $('.wall canvas'), gl = q.has('nogl') ? null : canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
let solid, reach, wall, start, sheet, white, grain, H, S;
if (gl) {
  solid = program(gl, solidGl, `#version 300 es
uniform vec4 uTo, uCut; uniform vec2 uRes; uniform float uSoft; out vec2 vUv; out float vFar;
void main(){ vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1); vUv = uCut.xy + k * uCut.zw; vec2 p = uTo.xy + k * uTo.zw; vFar = uSoft; gl_Position = vec4(p / uRes * 2. - 1., 0., 1.); }`, 'solid');
  reach = program(gl, reachGl, undefined, 'reach'); wall = program(gl, wallGl, undefined, 'wall');
  start = program(gl, `#version 300 es
precision highp float; uniform sampler2D uH; out vec4 o; void main(){ vec4 h = texelFetch(uH, ivec2(gl_FragCoord.xy), 0); o = vec4(h.rrr, h.b); }`, undefined, 'start');
  white = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, white); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
  for (const a of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, a, gl.NEAREST);
  grain = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, grain); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 128, 128, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(atob(noise), (c) => c.charCodeAt(0)));
  for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
}
function carve() { // all the words once, into one sheet
  const A = 2, words = blocks.filter((b) => !b.slab), W = Math.ceil(Math.max(...words.map((b) => b.w)) + 16); let y = 4, x = 0, row = 0;
  for (const b of [...words].sort((a, c) => c.h - a.h)) { const w = b.w + 16, h = b.h + 12; if (x + w > W) { x = 0; y += row; row = 0; } b.cut = [x + 8, y + 4]; x += w; row = Math.max(row, h); }
  const c = document.createElement('canvas'); c.width = W * A; c.height = Math.ceil(y + row + 4) * A; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  for (const b of words) {
    const o = b.el.getBoundingClientRect(), from = { left: o.left - b.cut[0], top: o.top - b.cut[1] }; paintText(g, b.el, from, A, '#fff', true);
    for (const s of b.el.matches('svg') ? [b.el] : []) { const r = s.getBoundingClientRect(), k = (r.width / 24) * A; g.setTransform(k, 0, 0, k, (r.left - from.left) * A, (r.top - from.top) * A); g.fillStyle = '#fff'; for (const p of $$('path', s)) g.fill(new Path2D(p.getAttribute('d')), 'evenodd'); g.setTransform(1, 0, 0, 1, 0, 0); }
    b.uv = [(b.cut[0] - 6) * A / c.width, (b.cut[1] - 4) * A / c.height, (b.w + 12) * A / c.width, (b.h + 8) * A / c.height];
  }
  sheet ||= gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sheet); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
}
let area = { y: 0, w: 0, h: 0 }; const MARGIN = 90;
function anchor() {
  const pad = Math.round(innerHeight * .3), w = root.clientWidth, h = innerHeight + pad * 2, top = scrollY, all = Math.max(document.body.scrollHeight, innerHeight);
  if (w === area.w && top >= area.y && top + innerHeight <= area.y + area.h) return;
  const y = Math.max(0, Math.floor(Math.min(top - pad, all - 10) * Q / 64) * 64) / Q, W = Math.ceil(w * Q), HH = Math.ceil(Math.min(h, all - y) * Q / 64) * 64; // the lamplight is blurred in blocks of up to 64 pixels, and those stay where they are on the page
  if (canvas.width !== W || canvas.height !== HH || !canvas.style.width) {
    canvas.width = W; canvas.height = HH; canvas.style.width = W / Q + 'px'; canvas.style.height = HH / Q + 'px';
    if (gl) {
      H?.free(); S?.forEach((t) => t.free()); const opt = { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR }; H = target(gl, W, HH, opt); S = [target(gl, W, HH, opt), target(gl, W, HH, opt)];
      gl.bindTexture(gl.TEXTURE_2D, H.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
  }
  area = { y, w, h: HH / Q }; canvas.style.transform = `translate(0,${y}px)`; standing = '';
}

const WIDE = .2; // how wide the sun is, for its height
const sun = { x: 0, y: 0, hx: 0, hy: 0, z: 200, Z: 200, low: .38, wide: 40, over: 0, high: 0, up: 1, held: null, dusk: 0 };
const RISE = big ? 15 : 9; // how far the pictures come out of the wall
const tall = (b) => (b.kind ? (b.r ? RISE * Math.min(1, b.open * 3) : 0) : (b.tall ? mix(b.tall, b.rest, sun.up) : b.up) * b.grow);
let standing = '', lit = ''; // what stood on the wall, and the light it stood in, when it was last drawn
function stand(W, HH, night) { // everything that stands on the wall, as heights. What comes up to meet you has a lamp behind it too
  gl.bindFramebuffer(gl.FRAMEBUFFER, H.fbo); gl.viewport(0, 0, W, HH); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST);
  gl.useProgram(solid.p); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.uniform2f(solid.u.uRes, W, HH);
  for (const b of [...blocks, ...pictures]) {
    const h = b.tall ? 0 : tall(b), y = b.y - area.y; if (!b.on || (!b.tall && h < .05) || y + b.h < 0 || y > area.h) continue;
    const c0 = b.clip ? Math.max(0, Math.round((b.clip[0] - area.y) * Q)) : 0, c1 = b.clip ? Math.min(HH, Math.round((b.clip[1] - area.y) * Q)) : HH; if (c1 <= c0) continue; gl.scissor(0, c0, W, c1 - c0);
    bind(gl, 0, b.kind ? b.tex : b.slab ? white : sheet, solid.u.uMask); gl.uniform4fv(solid.u.uCut, b.uv || [0, 0, 1, 1]);
    if (b.kind) gl.uniform4f(solid.u.uTo, Math.round(b.x * Q), Math.round(y * Q), b.r.w * b.pin, b.r.h * b.pin); else if (b.slab) gl.uniform4f(solid.u.uTo, ...[b.x, y, b.w, b.h].map((v) => Math.round(v * Q))); else gl.uniform4f(solid.u.uTo, (b.x - 6) * Q, (y - 4) * Q, (b.w + 12) * Q, (b.h + 8) * Q);
    gl.uniform1f(solid.u.uSoft, b.slab ? 1 : (b.soft || 0) * Q); gl.uniform1f(solid.u.uThick, h * Q); gl.uniform1f(solid.u.uPins, b.kind || b.slab ? 1 : 0); gl.uniform1f(solid.u.uBack, b.kind ? .8 : b.back || clamp(h / high(b)) * (b.slab ? .12 : 1)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  gl.disable(gl.BLEND); if (night) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, H.tex); gl.generateMipmap(gl.TEXTURE_2D); }
}
// Most of the page is empty wall. Only the strips that hold something, and its shadow, are worth a look at the sun
function strips(v0, v1, night, only) {
  const ly = sun.y - sun.high + scrollY, out = [];
  for (const b of [...blocks, ...pictures]) {
    const h = tall(b), f = h / (sun.z - h); if (!b.on || h < .05) continue; const reachOf = (y) => (b.tall ? (y - ly) * f : clamp(((y - ly) / sun.z) * h, -h / sun.low, h / sun.low)), m = 10 + h * .35 + (b.tall ? sun.wide * f : 0) + (night ? 44 : 0);
    let y0 = b.y + Math.min(0, reachOf(b.y)) - m, y1 = b.y + b.h + Math.max(0, reachOf(b.y + b.h)) + m; if (b.clip) { y0 = Math.max(y0, b.clip[0] - 60); y1 = Math.min(y1, b.clip[1] + 60); }
    y0 = Math.max(v0, Math.floor((y0 - area.y) * Q)); y1 = Math.min(v1, Math.ceil((y1 - area.y) * Q)); if (y1 > y0) out.push({ y0, y1, h: b.tall ? 0 : h, go: !only || (b.kind && b.moved) });
  }
  out.sort((a, b) => a.y0 - b.y0); const merged = []; for (const s of out) { const l = merged[merged.length - 1]; if (l && s.y0 <= l.y1 + 8) { l.y1 = Math.max(l.y1, s.y1); l.h = Math.max(l.h, s.h); l.go ||= s.go; } else merged.push(s); } return merged;
}
function paint() {
  anchor(); if (!gl) return flat(); const W = canvas.width, HH = canvas.height, night = sun.dusk > 0;
  const name = tall(blocks[0]), what = blocks.map((b) => `${b.tall ? 0 : tall(b).toFixed(2)},${b.y.toFixed(1)}`).join() + pictures.map((p) => p.open.toFixed(3) + p.y.toFixed(1)).join() + night, how = [name, sun.x, sun.y + scrollY, sun.z, sun.high, sun.up, sun.low, sun.dusk, scrollY].map((v) => v.toFixed(2)).join(), busy = pictures.some((p) => p.moved), same = what === standing && how === lit;
  if (same && !busy) return; if (what !== standing || busy) stand(W, HH, night); standing = what; lit = how;
  const v0 = Math.max(0, Math.floor((scrollY - area.y - MARGIN) * Q)), v1 = Math.min(HH, Math.ceil((scrollY - area.y + innerHeight + MARGIN) * Q)), at = [sun.x * Q, (sun.y - sun.high + scrollY - area.y) * Q, sun.z * Q], all = strips(v0, v1, night, same);
  const wallOn = (y0, y1, tex) => { // dots
    if (y1 <= y0) return; gl.scissor(0, HH - y1, W, y1 - y0); if (!tex && !night) { const c = rgb(DAY[0]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(...c, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    gl.useProgram(wall.p); bind(gl, 0, tex || S[0].tex, wall.u.uS); bind(gl, 1, H.tex, wall.u.uH); bind(gl, 2, grain, wall.u.uNoise); gl.uniform1f(wall.u.uBare, tex ? 0 : 1); gl.uniform2f(wall.u.uStrip, y0, y1);
    gl.uniform2f(wall.u.uRes, W, HH); gl.uniform2f(wall.u.uFrom, 0, Math.round(area.y * Q)); gl.uniform3fv(wall.u.uSun, at); gl.uniform1f(wall.u.uQ, Q); gl.uniform1f(wall.u.uDusk, sun.dusk); gl.uniform2f(wall.u.uView, (scrollY - area.y) * Q, innerHeight * Q); gl.uniform1f(wall.u.uLamp, (big ? 1.1 : 1.3) * ease((sun.dusk - .62) / .38)); gl.uniform1f(wall.u.uMoon, mix(1.9, 1, sun.up)); gl.uniform4f(wall.u.uName, name / sun.z, clamp(sun.wide * (name / (sun.z - name)) * .13, .2, 3) * Q, mix(.8, .36, sun.up), Q); gl.uniform1f(wall.u.uWide, sun.wide * Q);
    gl.uniform3fv(wall.u.uDay, DAY.flatMap(rgb)); gl.uniform3fv(wall.u.uNight, NIGHT.flatMap(rgb)); draw(gl, null, W, HH);
  };
  let y = v0; gl.enable(gl.SCISSOR_TEST);
  for (const s of all) {
    if (!same) wallOn(y, s.y0); y = s.y1; if (!s.go) continue;
    gl.scissor(0, s.y0, W, s.y1 - s.y0); gl.useProgram(start.p); bind(gl, 1, H.tex, start.u.uH); draw(gl, S[0].fbo, W, HH);
    gl.useProgram(reach.p); gl.uniform2f(reach.u.uRes, W, HH); gl.uniform3fv(reach.u.uSun, at); gl.uniform1f(reach.u.uWide, sun.wide * Q); gl.uniform1f(reach.u.uLow, sun.low); gl.uniform2f(reach.u.uStrip, s.y0, s.y1);
    const n = s.h ? clamp(Math.ceil(Math.log2((s.h / sun.low) * Q + 2)), 2, 10) : 0; for (let i = 0; i < n; i++) { gl.uniform1f(reach.u.uStep, 1 << i); bind(gl, 0, S[i & 1].tex, reach.u.uS); draw(gl, S[1 - (i & 1)].fbo, W, HH); }
    wallOn(s.y0, s.y1, S[n & 1].tex);
  }
  if (!same) wallOn(y, v1);
}
// No WebGL: the same question, asked once for every dot by the processor, and then the picture stays as it is
function flat() {
  const key = [scrollY > area.y ? area.y : 0, theme.now, pictures.map((p) => p.art.classList.contains('open')), area.w].join(); if (key === standing) return; standing = key; const W = canvas.width, HH = canvas.height, g = canvas.getContext('2d'), night = theme.now === 'dark', C = (night ? NIGHT : DAY).map((h) => rgb(h).map((v) => v * 255));
  const m = document.createElement('canvas'); m.width = W; m.height = HH; const k = m.getContext('2d', { willReadFrequently: true }); k.fillStyle = '#000'; k.fillRect(0, 0, W, HH); k.globalCompositeOperation = 'lighten';
  for (const b of blocks) if (b.rest) { const c = '#00f', o = { left: 0, top: area.y - scrollY }; if (b.el.matches('svg')) { const s = (b.w / 24) * Q; k.setTransform(s, 0, 0, s, b.x * Q, (b.y - area.y) * Q); k.fillStyle = c; for (const p of $$('path', b.el)) k.fill(new Path2D(p.getAttribute('d')), 'evenodd'); k.setTransform(1, 0, 0, 1, 0, 0); } else paintText(k, b.el, o, Q, c); }
  for (const p of pictures) if (p.r && p.art.classList.contains('open')) for (let y = 0, i = 0; y < p.r.h; y++) for (let x = 0; x < p.r.w; x++, i++) if (p.r.bytes[i] > 4) { k.fillStyle = `rgb(${Math.round((p.r.bytes[i] / 255) * RISE * Q)},255,204)`; k.fillRect(Math.round(p.x * Q) + x * p.pin, Math.round((p.y - area.y) * Q) + y * p.pin, p.pin, p.pin); }
  const d = k.getImageData(0, 0, W, HH).data, out = g.createImageData(W, HH), N = flat.N ||= Uint8Array.from(atob(noise), (c) => c.charCodeAt(0)), bn = (x, y) => (N[(y & 127) * 128 + (x & 127)] + .5) / 256, oy = Math.round(area.y * Q); place();
  const lx = sun.hx * Q, ly = (sun.hy - sun.over) * Q, Z = sun.Z * Q, wide = sun.Z * WIDE * Q, T = RISE * Q, near = blocks[0].rest / sun.Z;
  const glow = new Float32Array(W * HH); if (night) { const box = (src, r) => { const t = new Float32Array(W * HH), o = new Float32Array(W * HH); for (let y = 0; y < HH; y++) { let v = 0; for (let x = -r; x < W; x++) { v += (x + r < W ? src[y * W + x + r] : 0) - (x - r - 1 >= 0 ? src[y * W + x - r - 1] : 0); if (x >= 0) t[y * W + x] = v / (2 * r + 1); } } for (let x = 0; x < W; x++) { let v = 0; for (let y = -r; y < HH; y++) { v += (y + r < HH ? t[(y + r) * W + x] : 0) - (y - r - 1 >= 0 ? t[(y - r - 1) * W + x] : 0); if (y >= 0) o[y * W + x] = v / (2 * r + 1); } } return o; }; const a = new Float32Array(W * HH); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 2] / 255; const b = box(box(a, 3), 3), c = box(box(a, 12), 12); for (let i = 0; i < a.length; i++) glow[i] = (b[i] * .5 + c[i] * .7) * (big ? 1.1 : 1.5); }
  for (let y = 0, i = 0; y < HH; y++) for (let x = 0; x < W; x++, i++) {
    const t = bn(x, y + oy), a = bn(x + 37, y + oy + 71) * 6.283, r = Math.sqrt(bn(x + 89, y + oy + 17)) * wide, dx = lx + Math.cos(a) * r - x, dy = ly + Math.sin(a) * r - y, L = Math.hypot(dx, dy), e = Math.max(Z / L, .38), own = d[i * 4 + 1] ? d[i * 4] : 0, far = Math.min(L, (T - own) / e); let hit = 0;
    for (let s = 1.2; s < far; s += s < 12 ? 1 : 1.7) { const X = (x + (dx / L) * s) | 0, Y = (y + (dy / L) * s) | 0; if (X < 0 || Y < 0 || X >= W || Y >= HH) break; if (d[(Y * W + X) * 4] - own > s * e + .5) { hit = s; break; } }
    const nx = Math.round(x + (lx + Math.cos(a) * r * .13 - x) * near), ny = Math.round(y + (ly + Math.sin(a) * r * .13 - y) * near), name = nx >= 0 && ny >= 0 && nx < W && ny < HH && !d[(ny * W + nx) * 4 + 1] ? d[(ny * W + nx) * 4 + 2] / 255 : 0; if (name > t) hit ||= 1;
    const q0 = Math.max(name * .58, hit > 1 ? .74 - .61 * clamp(hit / Q / 100) : 0), moon = (.055 + .28 / (1 + (L / Q / 210) ** 2)) * (hit ? 0 : 1), lamp = glow[i] * (own > 1 ? .16 : 1), n = moon + lamp, c = night ? (t < n ? (t < lamp ? (t < lamp * lamp * .7 ? 5 : t < lamp * .5 ? 4 : 3) : t < moon * .3 ? 2 : 1) : 0) : t < q0 ? (t < q0 * q0 * .75 ? 3 : t < q0 * .55 ? 2 : 1) : 0;
    out.data[i * 4] = C[c][0]; out.data[i * 4 + 1] = C[c][1]; out.data[i * 4 + 2] = C[c][2]; out.data[i * 4 + 3] = 255;
  }
  g.putImageData(out, 0, 0);
}

// ---- time --------------------------------------------------------------------------------------------------
const disc = $('.sun'); let busyUntil = 0, born = 0;
function place() { // the day is as long as the page: the sun starts in the corner and goes down in the margin
  const m = $('main').getBoundingClientRect(), all = document.body.scrollHeight - innerHeight, k = clamp(scrollY / (big ? Math.max(all, 500) : all > 30 ? all : 1e9)), f = $('footer p').getBoundingClientRect(), low = f.top + f.height / 2 + scrollY - Math.max(all, 0);
  const S = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, back = S((scrollY - all + 130) / 120); // over the page at its beginning and its end, and out of the way of it in between: beside it, or on a phone outside the window
  if (big) { const out = S(scrollY / 110) * (all < 500 ? 1 : 1 - back); sun.hx = mix(m.right - 11, Math.min(m.right + 58, innerWidth - 34), out); sun.hy = mix(76, low, k); } else { const out = all > 260 ? S(scrollY / 110) * (1 - back) : 0; sun.hx = innerWidth + mix(-35, 150, out); sun.hy = mix(46, low, S(k)); }
  sun.Z = clamp(innerWidth * .44, 190, 640) * mix(1, .78, k * k); sun.over = (big ? 430 : 70) * (1 - k); // it stands a little higher in the sky than it looks
  const open = gl && !big && pictures.find((p) => p.art.classList.contains('open')), top = open ? open.y - scrollY : 0, near = open ? S((innerHeight - top) / 160) * S((top + open.h) / 160) : 0; // a phone has no margin to go down in: there it comes to the picture that is open, and stands at its corner
  sun.hx = mix(sun.hx, innerWidth - 12, near); sun.hy = mix(sun.hy, top + 4, near); sun.over = mix(sun.over, 30, near); if (!sun.held) sun.py -= (scrollY - (sun.was ?? scrollY)) * near; sun.was = scrollY; sun.near = near;
}
const ticker = clock((t, dt, last = true) => {
  let live = t < busyUntil; if (live) measure(); born += dt;
  // the sun: comes up once, follows a hand, goes home, and sets when it is night
  const night = theme.now === 'dark' ? 1 : 0; if (sun.dusk !== night) { sun.dusk = still ? night : clamp(sun.dusk + Math.sign(night - sun.dusk) * dt / 1.7); live = true; }
  const rise = still || q.has('calm') ? 1 : ease(born / 1.7); if (rise < 1) live = true;
  place(); let tx = sun.hx, ty = sun.hy; if (sun.held) { tx = sun.held.x; ty = sun.held.y; }
  if (!gl) { sun.held = null; tx = sun.hx; ty = sun.hy; } if (sun.held) sun.held.for = (sun.held.for || 0) + dt; const k = (still && !sun.held) || (sun.held && sun.held.tight) ? 1 : 1 - Math.exp(-dt * (sun.held ? 20 * clamp(sun.held.for / .2) ** 2 : 7)); sun.px += (tx - sun.px) * k; sun.py += (ty - sun.py) * k; if (Math.abs(tx - sun.px) + Math.abs(ty - sun.py) > .2) live = true;
  const down = clamp(sun.dusk * 2), moon = ease(sun.dusk * 2 - 1); sun.up += ((sun.held ? 0 : 1) - sun.up) * (1 - Math.exp(-dt * 8)); if (Math.abs((sun.held ? 0 : 1) - sun.up) > .01) live = true;
  sun.x = sun.px - (1 - rise) * (innerWidth * .9) + (sun.dusk < .5 ? -down * down * innerWidth * .12 : 0);
  sun.y = sun.py + (1 - rise) ** 2 * innerHeight * .8 + (sun.dusk < .5 ? down ** 1.6 * (innerHeight + 60 - sun.py) : -(1 - moon) * (sun.py + 60));
  sun.z = sun.Z * mix(big ? .62 : mix(.86, .58, sun.near), 1, sun.up) * mix(1, .26, sun.dusk < .5 ? down ** 2 : 0) * mix(.5, 1, rise); sun.low = mix(.38, .09, sun.dusk < .5 ? down ** 2 : 0); sun.wide = sun.Z * WIDE; sun.high = sun.over * sun.up * (sun.dusk < .5 ? 1 - down : 1);
  disc.style.transform = `translate(${sun.x}px,${sun.y}px)`; disc.classList.toggle('moon', sun.dusk >= .5);
  for (const b of blocks) { const d = b.to - b.up; b.up += d * (1 - Math.exp(-dt * 20)); if (Math.abs(d) > .03) live = true; else b.up = b.to; b.grow = still ? 1 : ease(born / .9); if (b.grow < 1) live = true; }
  for (const p of pictures) {
    p.moved = false; const want = p.art.classList.contains('open') ? 1 : 0; if (!want && p.open === 0) continue;
    p.open = still ? want : clamp(p.open + (want ? dt / .9 : -dt / .4)); if (!p.r) { p.pin = Math.round((big ? 8 : 7.33) * Q); p.r = relief(p.kind, Math.floor((p.w * Q) / p.pin), Math.floor((p.h * Q) / p.pin), rnd); if (gl) { p.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, p.tex); for (const a of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, a, gl.NEAREST); for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, a, gl.CLAMP_TO_EDGE); } }
    const seen = p.y + p.h > scrollY && p.y < scrollY + innerHeight, f = p.finger && { ...p.finger, x: ((p.finger.x - p.x) * Q) / p.pin, y: ((p.finger.y - p.y) * Q) / p.pin }; if (!seen && p.open === 1) continue;
    p.t += dt; const moving = p.r.step(p.t, still ? 1 : dt, p.open, f); if (f) p.finger.for = (p.finger.for || 0) + dt; if (moving || (p.r.alive && !still) || p.open < 1) live = true; p.moved = moving || p.open !== p.was; p.was = p.open; if (!gl) continue;
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, p.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, p.r.w, p.r.h, 0, gl.RED, gl.UNSIGNED_BYTE, p.r.bytes);
  }
  if (last) paint(); return live;
}, true);
let passed = 0, theme = themeState(() => { // every line changes colour in the moment the dusk passes over it
  const night = theme.now === 'dark'; root.dataset.look = night ? 'light' : 'dark'; // asking where a line is would start every change at once, so that is asked while it is still the other half of the day
  const lines = $$('h1, p, h2, li, figcaption, nav a, article, article button, article span, time, .plus').map((el) => [el, clamp(el.getBoundingClientRect().top / innerHeight) * .92]);
  for (const [el, y] of lines) el.style.transitionDelay = (still ? 0 : night ? .24 + y : 1.24 - y) + 's'; root.dataset.look = theme.now;
  clearTimeout(passed); passed = setTimeout(() => { for (const el of $$('[style*=delay]')) el.style.transitionDelay = ''; }, 2400); ticker.wake();
}); if (q.get('look')) theme.set(q.get('look')); sun.dusk = theme.now === 'dark' ? 1 : 0;

// ---- hands -------------------------------------------------------------------------------------------------
let own = null; const blockOf = (el) => { const l = el.closest?.('a, article button'); return l && blocks.find((b) => b.hand === l); };
const high = (b) => (b.slab ? 6 : 9), raise = (b, v) => { if (b && b.to !== v) { b.to = v; ticker.wake(); } };
disc.addEventListener('pointerdown', (e) => { disc.setPointerCapture(e.pointerId); own = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, disc: true, dx: sun.x - e.clientX, dy: sun.y - e.clientY }; });
disc.addEventListener('click', (e) => { if (e.detail === 0 || !own || own.far < 6) theme.toggle(); own = null; });
addEventListener('pointerdown', (e) => {
  const p = pictures.find((v) => v.el === e.target); if (p) { p.finger = { x: e.pageX, y: e.pageY, id: e.pointerId, down: true }; ticker.wake(); return; }
  const b = blockOf(e.target); if (b) return raise(b, b.slab ? 2.5 : .1);
  if (e.target.closest('.sun, p, li, h2') && e.pointerType === 'mouse') return;
  if (!e.target.closest('.sun')) { own = { id: e.pointerId, far: 9 }; sun.held = { x: e.clientX, y: e.clientY - (e.pointerType === 'mouse' ? 0 : 70) }; ticker.wake(); }
});
addEventListener('pointermove', (e) => {
  const p = pictures.find((v) => v.finger && v.finger.id === e.pointerId) || (e.pointerType === 'mouse' && pictures.find((v) => v.el === e.target)); if (p) { p.finger = { ...p.finger, x: e.pageX, y: e.pageY, id: e.pointerId }; ticker.wake(); }
  if (own && own.id === e.pointerId) { if (own.disc) { own.far = Math.max(own.far, Math.hypot(e.clientX - own.x, e.clientY - own.y)); if (own.far >= 6) { sun.held = { x: e.clientX + own.dx, y: e.clientY + own.dy, tight: true }; ticker.wake(); } } else if (sun.held) { sun.held.x = e.clientX; sun.held.y = e.clientY - (e.pointerType === 'mouse' ? 0 : 70); ticker.wake(); } }
});
// a mouse that carries the light does not select the page, and a finger that has come to rest on the name carries it anywhere.
// A swipe is still a swipe: it starts moving before the light has come
addEventListener('mousedown', (e) => { if (own && !e.target.closest('a, button')) e.preventDefault(); });
$('h1').addEventListener('touchmove', (e) => { if (sun.held && sun.held.for > .16 && e.cancelable) e.preventDefault(); }, { passive: false });
for (const p of pictures) p.el.addEventListener('touchmove', (e) => { if (p.finger && p.finger.for > .16 && e.cancelable) e.preventDefault(); }, { passive: false });
const drop = (e) => { for (const p of pictures) if (p.finger && p.finger.id === e.pointerId) { p.finger = null; ticker.wake(); } for (const b of blocks) if (b.hand && b.to !== b.rest) raise(b, e.pointerType === 'mouse' && e.type === 'pointerup' ? high(b) : b.rest); if (sun.held) { sun.held = null; ticker.wake(); } if (own && !own.disc) own = null; };
addEventListener('pointerup', drop); addEventListener('pointercancel', (e) => { drop(e); own = null; });
addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const b = blockOf(e.target); for (const o of blocks) if (o.hand && o !== b) raise(o, o.rest); if (b) raise(b, high(b)); });
addEventListener('focusin', (e) => { const b = blockOf(e.target); if (b && e.target.matches(':focus-visible')) raise(b, high(b)); }); addEventListener('focusout', (e) => { const b = blockOf(e.target); if (b) raise(b, b.rest); });
addEventListener('pointerout', (e) => { const p = pictures.find((v) => v.el === e.target); if (p && e.pointerType === 'mouse') { p.finger = null; ticker.wake(); } });
addEventListener('scroll', () => ticker.wake(), { passive: true });

function toggle(art, want = !art.classList.contains('open')) {
  for (const o of $$('article.open')) if (o !== art || !want) { o.classList.remove('open'); $('button', o).setAttribute('aria-expanded', 'false'); }
  art.classList.toggle('open', want); $('button', art).setAttribute('aria-expanded', want); busyUntil = ticker.t + .6; ticker.wake();
}
for (const a of $$('article')) $('button', a).addEventListener('click', () => toggle(a));

// ---- begin -------------------------------------------------------------------------------------------------
Promise.all(['400 40px Caslon', '400 16px Instrument', '500 16px Instrument'].map((f) => document.fonts.load(f))).then(() => {
  place(); sun.px = sun.hx; sun.py = sun.hy; measure(); for (const b of blocks) b.grow = 0; if (gl) { anchor(); carve(); }
  root.dataset.ready = '1'; ticker.wake(); if (ticker.manual || still) ticker.step(1 / 60, 1);
});
let rs = 0; addEventListener('resize', () => { cancelAnimationFrame(rs); rs = requestAnimationFrame(() => { area.w = 0; standing = ''; place(); measure(); if (gl) { anchor(); carve(); } ticker.wake(); paint(); }); });
window.__lab = { step: ticker.step, toggle: (id) => toggle(document.getElementById(id)), night: () => theme.toggle(), hold: (x, y) => { sun.held = x === undefined ? null : { x, y }; ticker.wake(); }, sun, blocks, pictures };
