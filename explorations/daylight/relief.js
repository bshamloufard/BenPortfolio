// Pictures made of pins. A small patch of the wall pushes out, white on white, and only its shadows tell you what it is.
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

export function relief(kind, w, h, rnd) {
  const to = new Float32Array(w * h), now = new Float32Array(w * h), bytes = new Uint8Array(w * h);
  const box = (x0, y0, x1, y1, v, max = false) => { for (let y = Math.max(0, Math.round(y0)); y < Math.min(h, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(w, Math.round(x1)); x++) { const i = y * w + x; to[i] = max ? Math.max(to[i], v) : v; } };
  const scene = {
    // memories come in all day, and at night somebody puts them in order
    valkai() {
      const c = 3, nx = Math.floor(w / c), ny = Math.floor(h / c), ox = (w - nx * c) >> 1, oy = (h - ny * c) >> 1, v = Float32Array.from({ length: nx * ny }, () => Math.ceil(rnd() * 6) / 6), up = new Float32Array(nx * ny); let next = 0, night = 2.2, sweep = -1, order = null;
      return (t, dt) => {
        if (sweep < 0 && t > night) { sweep = 0; order = [...v].sort((a, b) => a - b); }
        if (sweep >= 0) { const x0 = Math.floor(sweep); sweep += dt * nx / 1.5; for (let x = x0; x < Math.min(nx, sweep); x++) for (let y = 0; y < ny; y++) v[y * nx + x] = order[x * ny + y]; if (sweep >= nx) { sweep = -1; night = t + 7; next = t + 1.6; } }
        else if (t > next) { next = t + .055; const i = (rnd() * nx * ny) | 0; v[i] = Math.ceil(rnd() * 6) / 6; up[i] = 1; }
        for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = y * nx + x; up[i] *= Math.exp(-dt * 5); box(ox + x * c, oy + y * c, ox + (x + 1) * c, oy + (y + 1) * c, v[i] * .62 + up[i] * .38); }
      };
    },
    // receipts on their way to the merchant they belong to
    ramp() {
      const C = [...Array(9)].map((_, i) => ({ x: w * (.1 + .8 * ((i % 3) + .5 + (rnd() - .5) * .7) / 3), y: h * (.08 + .84 * (Math.floor(i / 3) + .5 + (rnd() - .5) * .7) / 3), n: 0 }));
      const P = [...Array(230)].map(() => ({})), born = (p, anywhere) => { const c = C[(rnd() * C.length) | 0], a = rnd() * 6.283, r = Math.sqrt(-2 * Math.log(1 - rnd() * .98)) * 1.9; p.c = c; p.tx = c.x + Math.cos(a) * r; p.ty = c.y + Math.sin(a) * r; p.x = anywhere ? rnd() * w : rnd() < .5 ? -1 : w; p.y = rnd() * h; p.v = .6 + rnd() * .8; p.age = anywhere ? rnd() * 3 : 0; p.end = 5 + rnd() * 7; };
      P.forEach((p) => born(p, true));
      return (t, dt) => {
        to.fill(0); for (const c of C) c.n = 0;
        for (const p of P) { p.age += dt; if (p.age > p.end) born(p); const k = 1 - Math.exp(-dt * p.v * 1.5); p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; const X = Math.round(p.x), Y = Math.round(p.y), d = Math.hypot(p.x - p.c.x, p.y - p.c.y); if (d < 5) p.c.n++; if (X >= 0 && Y >= 0 && X < w && Y < h) { const i = Y * w + X; to[i] = Math.max(to[i], d < 5 ? .34 : .5); } }
        for (const c of C) { const k = clamp(c.n / 22); box(c.x - 1.5, c.y - 1.5, c.x + 1.5, c.y + 1.5, .4 + .25 * k, true); box(c.x - .5, c.y - .5, c.x + .5, c.y + .5, .5 + .5 * k, true); }
      };
    },
    // every query is a row, as long as it took
    amazon() {
      const pitch = 3, n = Math.floor(h / pitch), Q = [...Array(n)].map((_, i) => ({ t0: -rnd() * 2.4 - i * .05 })), set = (q) => { const L = clamp(.16 - .34 * Math.log(1 - rnd() * .93), .12, 1); q.long = L; q.parts = []; let a = 0; while (a < L) { const s = (.06 + rnd() * .22); q.parts.push([a, Math.min(L, a + s), [.3, .55, .85][(rnd() * 3) | 0]]); a += s; } }; Q.forEach(set);
      return (t, dt) => { to.fill(0); Q.forEach((q, i) => { let a = (t - q.t0) * .36; if (a > q.long + .9) { set(q); q.t0 = t; a = 0; } const sink = clamp((a - q.long - .6) * 4); for (const [x0, x1, v] of q.parts) if (a > x0) box(1 + x0 * (w - 2), i * pitch, 1 + Math.min(a, x1) * (w - 2) - (a > x1 && x1 < q.long ? .6 : 0), i * pitch + 2, v * (1 - sink)); }); };
    },
    // two rooms. The light in them is never the same twice
    bair() {
      const s = h / 27, W = (v) => v * s, room = (x, y, a, b) => { box(x, y, x + a, y + 1, 1); box(x, y + b - 1, x + a, y + b, 1); box(x, y, x + 1, y + b, 1); box(x + a - 1, y, x + a, y + b, 1); };
      return () => {
        to.fill(0); const m = Math.round(w * .56);
        room(0, 0, m, h); room(m - 1, 0, w - m + 1, h); box(m - 1, W(16), m, W(21), 0); box(W(5), h - 1, W(10), h, 0); box(W(4), 0, W(11), 1, .35); box(w - W(11), 0, w - W(5), 1, .35);
        box(W(2), W(3), W(9), W(13), .34); box(W(2.5), W(3.6), W(5), W(6), .48); box(W(6), W(3.6), W(8.5), W(6), .48); box(W(10), W(3), W(12), W(5), .42); box(W(2), W(19), W(5), W(25), .8); box(m - W(8), W(8), m - W(3), W(11), .5); box(m - W(6.5), W(12), m - W(4.5), W(14), .36);
        box(m + W(3), W(6), m + W(7), W(14), .42); box(m + W(2), W(6), m + W(3), W(14), .62); box(m + W(9), W(8), m + W(12), W(12), .26); box(w - W(4), W(18), w - W(2), W(20), .9); box(m + W(3), W(21), m + W(10), W(23.6), .55);
      };
    },
    // build something
    roblox() {
      const c = 2, nx = Math.floor(w / c), ny = Math.floor(h / c), v = new Float32Array(nx * ny); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const dx = (x - nx * .46) / (nx * .42), dy = (y - ny * .52) / (ny * .5), r = Math.hypot(dx, dy) + .16 * Math.sin(x * .9) * Math.cos(y * .7); v[y * nx + x] = r < .3 ? .6 : r < .55 ? .4 : r < .86 ? .2 : 0; }
      for (const [x, y, z] of [[.42, .42, 1], [.5, .42, 1], [.42, .55, 1], [.5, .55, 1], [.46, .48, .8]]) v[Math.round(y * ny) * nx + Math.round(x * nx)] = z;
      return (t, dt, f) => { if (f) { const X = Math.floor(f.x / c), Y = Math.floor(f.y / c); if (X >= 0 && Y >= 0 && X < nx && Y < ny && (X !== f.cx || Y !== f.cy)) { f.cx = X; f.cy = Y; const i = Y * nx + X; v[i] = v[i] >= .99 ? 0 : v[i] + .2; } } for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) box(x * c, y * c, x * c + c, y * c + c, v[y * nx + x]); };
    },
  }[kind]();
  return {
    w, h, bytes, now, alive: kind !== 'bair' && kind !== 'roblox',
    step(t, dt, open, finger) { // open: 0 flat wall, 1 picture. It pushes out from the left
      scene(t, dt, finger); let moving = false; const k = 1 - Math.exp(-dt * 13);
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
        let v = to[i] * clamp(open * 2.2 - (x / w) * 1.2); if (finger && kind !== 'roblox') { const d = ((x + .5 - finger.x) ** 2 + (y + .5 - finger.y) ** 2) / 14; if (d < 5) v = Math.max(v, Math.exp(-d)); }
        const d = v - now[i]; if (Math.abs(d) > .002) { now[i] += d * k; moving = true; } bytes[i] = Math.min(255, now[i] * 255);
      }
      return moving;
    },
  };
}
