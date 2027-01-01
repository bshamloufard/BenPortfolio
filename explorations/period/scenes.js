// What the period pours out into. A scene gives every grain a seat, and moves the seats while you watch.
// Each one is the job itself: merchants looking for their centroid, memories tidied up overnight, a trace.
import { icon } from './icons.js';
import orchard from './orchard.webp';

const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ease = (u) => u * u * (3 - 2 * u);
// an even, slightly woven field of n seats over a w × h sheet
function weave(n, w, h) {
  const s = Math.sqrt((w * h) / n / .866), cols = Math.max(1, Math.round(w / s)), rows = Math.ceil(n / cols), out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const r = (i / cols) | 0, c = i % cols; out[i * 2] = ((c + (r & 1 ? .75 : .25)) / cols) * w; out[i * 2 + 1] = ((r + .5) / rows) * h; }
  return out;
}
const inside = (p, R, m = 30) => p.x > R.x - m && p.x < R.x + R.w + m && p.y > R.y - m && p.y < R.y + R.h + m;
// the finger, eased: how present it is and where
function touch() {
  const f = { k: 0, x: 0, y: 0, idle: 9 };
  f.step = (p, R, dt) => { const on = p.on && inside(p, R); f.idle = on ? 0 : f.idle + dt; const q = f.k < .03 ? 1 : 1 - Math.exp(-dt * 34); if (on) { f.x += (p.x - f.x) * q; f.y += (p.y - f.y) * q; } f.k += ((on ? 1 : 0) - f.k) * (1 - Math.exp(-dt * 8)); return on; };
  return f;
}

export const scenes = {
  // the page before anything happens: dotted paper
  paper: ({ N, SX, SY, TONE }) => ({
    place(r) {
      const pitch = Math.max(9.5, Math.sqrt((r.w * r.h) / N)), cols = Math.floor(r.w / pitch), rows = Math.floor(r.h / pitch), m = cols * rows;
      const ox = (r.w - (cols - 1) * pitch) / 2, oy = (r.h - (rows - 1) * pitch) / 2;
      for (let i = 0; i < N; i++) { const k = i % m; SX[i] = r.x + ox + (k % cols) * pitch; SY[i] = r.y + oy + ((k / cols) | 0) * pitch; TONE[i] = 2; }
    },
    step: () => false,
  }),

  icon: ({ N, SX, SY, TONE }) => ({
    place(r) {
      const p = icon(r.name), m = p.length / 2, k = 1.08;
      for (let i = 0; i < N; i++) { const j = Math.floor(((i * 7919) % N) / N * m); SX[i] = r.x - r.d * .3 + p[j * 2] * k; SY[i] = r.y + r.d * .5 - 13.4 * k + p[j * 2 + 1] * k; TONE[i] = 0; }
    },
    step: () => false,
  }),

  // Ramp: every grain is a merchant, every cell a centroid, and now and then a receipt finds its own.
  // Your finger is one more centroid.
  merchants: ({ N, SX, SY, TONE, JUMP, rnd, small, grain }) => {
    const M = small ? 22 : 38, c = [], RC = 7, G = 9, f = touch(); let base, R, w = 0, h = 0;
    for (let j = 0; j < M; j++) c.push({ x: rnd(), y: rnd(), g: .2 + 1.3 * rnd() ** 2.2, a: rnd() * TAU, s: .5 + rnd(), sx: 0, sy: 0, n: 0, beat: 0 });
    const bills = [...Array(RC)].map((_, j) => ({ t: -j * .75, to: 0, y: 0 }));
    const relax = (k) => { for (const o of c) if (o.n) { o.x += (o.sx / o.n - o.x) * k; o.y += (o.sy / o.n - o.y) * k; } };
    const assign = () => {
      const g = (w * h) / M / 9, px = f.x - R.x, py = f.y - R.y, fw = f.k * (small ? 3000 : 5200), finger = f.k > .01;
      for (const o of c) { o.sx = o.sy = o.n = 0; }
      for (let i = RC * G; i < N; i++) {
        const x = base[i * 2], y = base[i * 2 + 1]; let b = -1, d1 = 1e9, d2 = 1e9;
        for (let j = 0; j < M; j++) { const o = c[j], dx = x - o.x, dy = y - o.y, d = dx * dx + dy * dy - o.g * g; if (d < d1) { d2 = d1; d1 = d; b = j; } else if (d < d2) d2 = d; }
        let ox = c[b].x, oy = c[b].y, beat = c[b].beat;
        if (finger) { const dx = x - px, dy = y - py, d = dx * dx + dy * dy - fw; if (d < d1) { d2 = d1; d1 = d; b = -1; ox = px; oy = py; beat = 0; } else if (d < d2) d2 = d; }
        const ex = x - ox, ey = y - oy, r = Math.sqrt(ex * ex + ey * ey), edge = (d2 - d1) / (2 * r + 26), u = r / (r + edge + .001); // 0 in the middle of a cell, 1 at its border
        const k = u > 0 ? Math.pow(u, .42) * (.93 + beat * .06 * Math.sin(u * 9 - beat * 7)) : 1;
        SX[i] = R.x + ox + ex * k; SY[i] = R.y + oy + ey * k;
        if (b >= 0) { const o = c[b]; o.sx += x; o.sy += y; o.n++; }
      }
      bills.forEach((q, j) => {
        const o = c[q.t > 0 ? q.to : q.was || 0], u = clamp(q.t / 1.5), e = ease(u), x = q.t > 0 ? 4 + (o.x - 4) * e : o.x, y = q.t > 0 ? q.y + (o.y - q.y) * e * e : o.y;
        for (let i = 0; i < G; i++) { const n = j * G + i; SX[n] = R.x + x + ((i % 3) - 1) * grain; SY[n] = R.y + y + (((i / 3) | 0) - 1) * grain; if (q.t > 0 && TONE[n] !== 3) JUMP[n] = 1; TONE[n] = q.t > 0 ? 3 : 0; }
      });
    };
    return {
      place(r) {
        const first = !base || Math.abs(r.w - w) > 1; R = r;
        if (first) { w = r.w; h = r.h; base = weave(N, w, h); for (const o of c) { if (o.x <= 1 && o.y <= 1) { o.x *= w; o.y *= h; } } for (let n = 0; n < 14; n++) { assign(); relax(.8); } bills.forEach((q) => { q.to = (rnd() * M) | 0; q.y = rnd() * h; }); }
        TONE.fill(0); assign();
      },
      near: (p) => inside(p, R),
      step(t, dt, p) {
        if (!dt) { assign(); return true; }
        f.step(p, R, dt);
        for (const o of c) { o.a += dt * .5 * o.s; o.x += Math.cos(o.a) * 6 * dt; o.y += Math.sin(o.a * 1.3) * 6 * dt; o.beat = Math.max(0, o.beat - dt * 1.6); }
        for (const q of bills) { q.t += dt; if (q.t > 1.5) { c[q.to].beat = 1; q.was = q.to; q.t = -.4 - rnd() * 2.6; q.to = (rnd() * M) | 0; q.y = rnd() * h; } }
        relax(1 - Math.exp(-dt * 1.4)); assign();
        return f.idle < 7;
      },
    };
  },

  // Valkai: one tile for every user's memory. By day it gathers dust, and every night it is dreamt tidy again.
  memory: ({ N, SX, SY, TONE, rnd, small, grain }) => {
    const PER = 112, f = touch(); let R, cols = 0, rows = 0, T = 0, tile, cell, when = .6; // when: how far into the night we are
    const ux = new Float32Array(N), uy = new Float32Array(N), ph = new Float32Array(N), wake = new Float32Array(N); let z;
    for (let i = 0; i < N; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()); ux[i] = Math.cos(a) * r; uy[i] = Math.sin(a) * r; ph[i] = rnd() * TAU; wake[i] = rnd(); }
    const glyph = () => { // seven by seven, mirrored, never two alike
      for (;;) { const on = []; for (let y = 0; y < 7; y++) for (let x = 0; x < 4; x++) if (rnd() < (x === 3 ? .62 : .54)) { on.push([x, y]); if (x < 3) on.push([6 - x, y]); } if (on.length >= 24 && on.length <= 30) return on; }
    };
    const draw = (t) => {
      const px = f.x - R.x, py = f.y - R.y, pw = R.w / cols, phh = R.h / rows, half = cell * 3.5, rad = small ? 62 : 84;
      for (let i = 0; i < N; i++) {
        const n = i % T, m = (i / T) | 0, g = tile[n], s = g[(m >> 2) % g.length], cxx = (n % cols + .5) * pw, cyy = ((n / cols | 0) + .5) * phh;
        const sx = cxx - half + s[0] * cell + ((m & 1) + .5) * grain, sy = cyy - half + s[1] * cell + (((m >> 1) & 1) + .5) * grain;
        const loose = clamp((z[n] - wake[i]) * 5 + .5), e = ease(loose), dr = pw * .62;
        let x = sx + (cxx + ux[i] * dr + Math.cos(ph[i] + t * .6) * 2.5 - sx) * e, y = sy + (cyy + uy[i] * dr + Math.sin(ph[i] * 1.7 + t * .5) * 2.5 - sy) * e;
        if (f.k > .01) { const dx = x - px, dy = y - py, d = Math.hypot(dx, dy) + .01; if (d < rad) { const q = 1 - d / rad, a = q * q * f.k * 30, c = Math.cos(t * 1.1 + ph[i]) * .5; x += (dx / d) * a - (dy / d) * a * c; y += (dy / d) * a + (dx / d) * a * c; } }
        SX[i] = R.x + x; SY[i] = R.y + y;
      }
    };
    return {
      place(r) {
        R = r; TONE.fill(0);
        if (!tile) { T = Math.floor(N / PER); cols = Math.round(Math.sqrt((T * r.w) / r.h)); rows = Math.floor(T / cols); T = cols * rows; cell = grain * 2; tile = [...Array(T)].map(glyph); z = new Float32Array(T).fill(.85); }
        draw(0);
      },
      near: (p) => inside(p, R),
      step(t, dt, p) {
        if (dt) {
          f.step(p, R, dt); when += dt / 6.5; if (when > 1.25) when = -.12;
          for (let n = 0; n < T; n++) { const x = (n % cols + .5) / cols, past = when * 1.35 - x; const goal = past > 0 && past < .5 ? 0 : past <= 0 ? .8 : .1 + .28 * (past - .5); z[n] += (goal - z[n]) * (1 - Math.exp(-dt * (goal < z[n] ? 7 : 1.1))); }
        }
        draw(t); return f.idle < 9;
      },
    };
  },

  // Amazon: every grain is a query, and it falls onto the pile of those that took as long. Most are quick,
  // a few take forever. Your finger draws the line between the two.
  traces: ({ N, SX, SY, TONE, JUMP, rnd }) => {
    const f = touch(), col = new Uint16Array(N), rank = new Float32Array(N), lap = new Int32Array(N); let R, p, cols, n, ph, hill, clock = 0;
    const often = (x) => { const u = x * 6.2 + .04, l = Math.log(u / 1.25) / .66; return Math.exp(-l * l / 2) / u * (1 + .05 * Math.sin(x * 61)) + .035 * Math.exp(-((u - 4.2) ** 2) / .16) + .004; };
    const lay = (w, h) => {
      let sum = 0, most = 0; for (let i = 0; i < 400; i++) { const d = often((i + .5) / 400); sum += d; most = Math.max(most, d); }
      p = Math.sqrt((h * .9 * w) / (N * (most / sum) * 400)); cols = Math.floor(w / p); n = new Uint16Array(cols); ph = new Float32Array(cols); // the tallest pile just fits
      let all = 0, acc = 0, i = 0; for (let c = 0; c < cols; c++) all += often((c + .5) / cols);
      for (let c = 0; c < cols; c++) { acc += (often((c + .5) / cols) / all) * N; const k = Math.max(0, Math.min(N, Math.round(acc)) - i); for (let j = 0; j < k; j++) { col[i + j] = c; rank[i + j] = j; } n[c] = k; ph[c] = rnd() * 99; i += k; }
      while (i < N) { col[i] = (cols * .2) | 0; rank[i] = 0; i++; }
      hill = h;
    };
    const pile = () => {
      const px = f.x - R.x, py = f.y - R.y, rr = f.k * 520, off = (R.w - cols * p) / 2;
      for (let i = 0; i < N; i++) {
        const c = col[i], m = n[c] || 1, rate = m * .05 + .03, air = Math.min(rate * .6, m * .5), v = (rank[i] + ph[c] - clock * rate) / m, w = Math.floor(v), r = (v - w) * m; if (w !== lap[i]) { lap[i] = w; JUMP[i] = 1; }
        const top = m - air; let x = off + (c + .5) * p, y = hill - (Math.floor(Math.min(r, top)) + .5) * p;
        if (r > top) { const u = 1 - (r - top) / air; y = y * u * u; } // still falling
        TONE[i] = f.k > .05 && x > px ? 2 : 0;
        if (rr > 20) { const dx = x - px, dy = y - py, d2 = dx * dx + dy * dy + .01, k = Math.sqrt(1 + (rr * Math.exp(-d2 / (rr * 3))) / d2); x = px + dx * k; y = py + dy * k; }
        SX[i] = R.x + x; SY[i] = R.y + y;
      }
    };
    return {
      place(r) { R = r; if (!hill) lay(r.w, r.h); pile(); JUMP.fill(0); },
      near: (q) => inside(q, R),
      step(t, dt, q) { if (dt) { f.step(q, R, dt); clock += dt; } pile(); return f.idle < 9; },
    };
  },

  // Berkeley AI Research: one of the generated images. By day its shadows are drawn, at night its lights.
  // Push the ink aside and the picture itself is under it. Tap, and the ink becomes the frame.
  orchard: ({ N, SX, SY, TONE, grain, look }) => {
    const f = touch(), img = new Image(); let R, lum, seats, pale, shot, wide = 0, to = 0, cx = 0, cy = 0; img.src = orchard; img.alt = 'A procedurally generated orchard with fruit trees, grass, and rocks';
    const scene = {
      place(r, fig) { R = r; TONE.fill(0); if (fig && !shot) { shot = img; fig.append(img); } if (!lum && img.complete && img.naturalWidth) this.read(); else if (!lum) { img.onload = () => { this.read(); }; } this.seat(); },
      read() { const c = document.createElement('canvas'), W = Math.round(R.w / grain), H = Math.round(R.h / grain); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); const k = Math.max(W / img.naturalWidth, H / img.naturalHeight); x.drawImage(img, (W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) * .62, img.naturalWidth * k, img.naturalHeight * k); const d = x.getImageData(0, 0, W, H).data; lum = { W, H, v: new Float32Array(W * H) }; for (let i = 0; i < W * H; i++) lum.v[i] = (d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11) / 255; this.look(look()); },
      look(now) { // every spot is as dark as it is next to its surroundings. Then spend exactly the ink there is: find the exposure that uses all of it, and diffuse the error
        const { W, H, v } = lum, near = (src) => { const r = Math.round(W / 15), b = [src, new Float32Array(W * H)]; for (let n = 0; n < 4; n++) { const [s, o] = b, L = n & 1 ? H : W, M = n & 1 ? W : H, a = n & 1 ? W : 1, c = n & 1 ? 1 : W; for (let m = 0; m < M; m++) { let k = 0, t = 0; for (let x = -r; x < L; x++) { if (x + r < L) { t += s[m * c + (x + r) * a]; k++; } if (x - r - 1 >= 0) { t -= s[m * c + (x - r - 1) * a]; k--; } if (x >= 0) o[m * c + x * a] = t / k; } } b[0] = o; b[1] = n ? s : new Float32Array(W * H); } return b[0]; };
        const mean = near(v), off = near(v.map((x, i) => (x - mean[i]) ** 2)), u = v.map((x, i) => { const q = ease(clamp(.5 + ((x - mean[i]) / (Math.sqrt(off[i]) + .045)) * (now === 'dark' ? .2 : .32) + (mean[i] - .5) * .55)); return now === 'dark' ? q : 1 - q; }); let lo = .2, hi = 40;
        for (let n = 0; n < 24; n++) { const g = (lo + hi) / 2; let s = 0; for (let i = 0; i < W * H; i++) s += Math.pow(u[i], g); if (s > N * .985) lo = g; else hi = g; }
        const e = u.map((x) => Math.pow(x, hi)), thin = e.map((x) => (x < .3 ? 1 : 0)); pale = [];
        const out = []; for (let y = 0; y < H; y++) { const dir = y & 1 ? -1 : 1; for (let n = 0; n < W; n++) { const x = dir > 0 ? n : W - 1 - n, i = y * W + x, on = e[i] > .5 ? 1 : 0, q = e[i] - on; if (on) { out.push(x, y); pale.push(thin[i]); } const a = x + dir; if (a >= 0 && a < W) e[i + dir] += q * .4375; if (y + 1 < H) { e[i + W] += q * .3125; if (a >= 0 && a < W) e[i + W + dir] += q * .0625; const b = x - dir; if (b >= 0 && b < W) e[i + W - dir] += q * .1875; } } }
        seats = out;
      },
      press() { to = to ? 0 : 1; if (to) { cx = f.x; cy = f.y; } },
      seat() {
        if (!seats) { SX.fill(R.x + R.w / 2); SY.fill(R.y + R.h / 2); return; }
        const m = seats.length / 2, rr = f.k * 3600 + wide * (R.w * R.w + R.h * R.h) * 1.1, ax = wide > .01 ? cx : f.x, ay = wide > .01 ? cy : f.y, px = ax - R.x, py = ay - R.y, tight = 2.2 + wide * 60;
        for (let i = 0; i < N; i++) {
          const j = Math.floor((i * m) / N); let x = (seats[j * 2] + .5) * grain, y = (seats[j * 2 + 1] + .5) * grain;
          if (rr > 20) { const dx = x - px, dy = y - py, d2 = dx * dx + dy * dy + .01, k = Math.sqrt(1 + (rr * Math.exp(-d2 / (rr * tight))) / d2); x = clamp(px + dx * k, -1.5, R.w + 1.5); y = clamp(py + dy * k, -1.5, R.h + 1.5); }
          SX[i] = R.x + x; SY[i] = R.y + y; TONE[i] = pale[j];
        }
        if (shot) shot.style.clipPath = `circle(${Math.sqrt(rr) * .985}px at ${px.toFixed(1)}px ${py.toFixed(1)}px)`;
      },
      near: (p) => inside(p, R),
      step(t, dt, p) { if (dt) { f.step(p, R, dt); if (to && !f.k && !cx) { cx = R.x + R.w / 2; cy = R.y + R.h / 2; } wide += (to - wide) * (1 - Math.exp(-dt * 5)); if (Math.abs(to - wide) < .0005) wide = to; } this.seat(); return f.k > .002 || !seats || wide !== to; },
    };
    return scene;
  },

  // Roblox: a little world to build in. It grows under your finger, one block at a time.
  blocks: ({ N, SX, SY, TONE, small, look }) => {
    const f = touch(), A = small ? 24 : 30, B = A / 2, C = small ? 15 : 18; let R, list;
    const hills = (x, y) => Math.max(0, Math.round(1.7 + 1.9 * Math.sin(x * .55 + 1) * Math.cos(y * .47) + 1.3 * Math.sin((x + y) * .31 + 2)));
    return {
      place(r) {
        R = r; TONE.fill(0);
        if (!list) {
          const map = new Map(), n = Math.ceil(r.w / A + r.h / B); list = [];
          for (let s = -n; s < n; s++) for (let d = -n; d < n; d++) { if ((s + d) & 1) continue; const i = (s + d) / 2, j = (s - d) / 2, x = r.w / 2 + d * A, y = s * B + r.h * .56; if (x < A - 1 || x > r.w - A + 1 || y < C * 4.4 || y > r.h - B - C) continue; const b = { i, j, x, y, want: hills(i, j), v: 0 }; b.h = b.want; list.push(b); map.set(i + ',' + j, b); }
          for (const b of list) { b.l = map.get(b.i + ',' + (b.j + 1)); b.r = map.get((b.i + 1) + ',' + b.j); }
        }
        this.seat();
      },
      seat() {
        const night = look() === 'dark', wt = night ? .3 : .035, wl = night ? .075 : .17, wr = night ? .02 : .42, base = -1.1, faces = []; let sum = 0;
        for (const b of list) { // top, left and right of every block, as far as you can see them
          const l = Math.max(0, b.h - (b.l ? b.l.h : base)) * C, r = Math.max(0, b.h - (b.r ? b.r.h : base)) * C, y = b.y - b.h * C;
          faces.push([0, b.x, y, 0, (sum += A * B * 2 * wt)], [1, b.x, y, l, (sum += A * l * wl)], [2, b.x, y, r, (sum += A * r * wr)]);
        }
        let k = 0, from = 0, q = null, n = 0, cols = 1, rows = 1, i0 = 0;
        for (let i = 0; i < N; i++) {
          const at = ((i + .5) / N) * sum;
          if (!q || at >= q[4]) { while (at >= faces[k][4]) { from = faces[k][4]; k++; } q = faces[k]; i0 = i; n = Math.max(1, Math.round(((q[4] - from) / sum) * N)); const W = A, H = q[0] ? q[3] : B * 2; cols = Math.max(1, Math.round(Math.sqrt((n * W) / Math.max(1, H)))); rows = Math.max(1, Math.ceil(n / cols)); }
          const m = i - i0, c = m % cols, w = (m / cols) | 0, u = (c + (w & 1 ? .75 : .25)) / cols, v = (w + .5) / rows; let x, y;
          if (!q[0]) { x = q[1] + (u - v) * A; y = q[2] - B + (u + v) * B; } else if (q[0] === 1) { x = q[1] - A + u * A; y = q[2] + u * B + v * q[3]; } else { x = q[1] + u * A; y = q[2] + B - u * B + v * q[3]; }
          SX[i] = R.x + x; SY[i] = R.y + y;
        }
      },
      look() { this.seat(); },
      near: (p) => inside(p, R),
      step(t, dt, p) {
        if (dt) {
          f.step(p, R, dt); const px = f.x - R.x, py = f.y - R.y + C * 2;
          for (const b of list) { const d = Math.hypot(b.x - px, (b.y - py) * 1.7), up = Math.round(f.k * 3.6 * Math.exp(-(d * d) / (small ? 2400 : 4200))), w = 17; b.v += (w * w * (b.want + up - b.h) - 2 * w * b.v) * dt; b.h += b.v * dt; }
        }
        this.seat(); return f.idle < 2;
      },
    };
  },
};
