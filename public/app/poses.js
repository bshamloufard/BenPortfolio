// Poses: how the ribbon lies for each part of the story. Geometry is in CSS pixels.
// A pose holds, for every stripe and sample, a centre (x, y) and an across vector (dx, dy).

const { sin, cos, exp, hypot, min, max, abs, floor, round, PI, SQRT1_2, sqrt, atan2 } = Math,
  TAU = PI * 2;
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = x => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
export const glide = x => {
  x = clamp(x);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
// One step of a spring that never swings past where it is going. Gives back the new place and speed.
export const spring = (x, speed, w, dt, to = 0) => {
  const d = x - to,
    q = (speed + w * d) * dt,
    e = exp(-w * dt);
  return [to + (d + q) * e, (speed - w * q) * e];
};

// Undyed silk is Ben's own work. Each stripe is a place he has worked or studied.
export const STRIPES = [
  ['silk', 0.4],
  ['madder', 0.075],
  ['silk', 0.033],
  ['saffron', 0.055],
  ['silk', 0.033],
  ['weld', 0.037],
  ['silk', 0.033],
  ['indigo', 0.105],
  ['silk', 0.229],
];
export const G = STRIPES.length;
let edge = -0.5;
export const LANES = STRIPES.map(([, share]) => {
  const lane = [edge + share / 2, share];
  edge += share;
  return lane;
});
export const threads = (total, least = 2) => STRIPES.map(([, share]) => max(least, round(share * total)));
export const pose = M => new Float32Array(M * G * 4);

// Lay every stripe side by side along one centre line.
export function lay(out, M, k, x, y, dx, dy) {
  for (let g = 0; g < G; g++) {
    const o = (g * M + k) * 4,
      at = LANES[g][0],
      share = LANES[g][1];
    out[o] = x + dx * at;
    out[o + 1] = y + dy * at;
    out[o + 2] = dx * share;
    out[o + 3] = dy * share;
  }
}

/* Lettering: one continuous pen stroke, x-height 100, y up. */
export const LETTERS =
  'M -1100 -40 C -760 -90 -420 -70 -210 30 C -110 78 -26 160 6 226 C 24 264 0 276 -14 244 C -28 208 -20 120 -18 62 C -16 10 10 -4 40 -3 C 84 0 108 32 104 66 C 101 94 76 106 58 98 C 42 90 48 70 70 74 C 98 80 124 102 158 110 C 204 120 230 96 224 70 C 218 46 190 35 176 31 C 210 34 244 12 240 -32 C 236 -80 182 -106 150 -86 C 124 -68 156 -32 214 -14 C 268 3 294 62 312 95 C 325 106 323 60 321 4 C 324 52 350 104 382 102 C 414 100 412 52 410 26 C 410 0 426 -8 456 0 C 580 34 800 60 1400 -60';
export const AT =
  'M 96 74 C 84 98 40 104 14 66 C -8 32 6 -6 40 -4 C 72 -2 94 34 102 70 C 98 34 100 -2 128 -4 C 166 -6 192 44 180 98 C 166 160 100 190 36 172 C -40 150 -84 70 -58 -8 C -36 -76 40 -104 120 -84 C 260 -48 520 -70 1500 -40';

function flatten(d) {
  const n = d.match(/-?[\d.]+/g).map(Number),
    out = [[n[0], n[1]]];
  let [x, y] = n;
  for (let i = 2; i < n.length; i += 6) {
    const [a, b, c, e, f, g] = n.slice(i, i + 6);
    for (let s = 1; s <= 120; s++) {
      const t = s / 120,
        u = 1 - t,
        A = u * u * u,
        B = 3 * u * u * t,
        C = 3 * u * t * t,
        E = t * t * t;
      out.push([A * x + B * a + C * c + E * f, A * y + B * b + C * e + E * g]);
    }
    x = f;
    y = g;
  }
  return out;
}
// Spend samples where the stroke turns rather than on the long straight tails.
function resample(points, M, bend, run) {
  const weight = [0];
  for (let k = 1; k < points.length; k++) {
    const a = points[max(0, k - 3)],
      b = points[k],
      c = points[min(points.length - 1, k + 3)],
      p = points[k - 1];
    let turn = abs(atan2(c[1] - b[1], c[0] - b[0]) - atan2(b[1] - a[1], b[0] - a[0]));
    if (turn > PI) turn = TAU - turn;
    weight.push(weight[k - 1] + hypot(b[0] - p[0], b[1] - p[1]) * run + min(turn, 1.2) * bend);
  }
  const out = [],
    total = weight.at(-1);
  let j = 0;
  for (let k = 0; k < M; k++) {
    const t = (total * k) / (M - 1);
    while (j < weight.length - 2 && weight[j + 1] < t) j++;
    const f = (t - weight[j]) / max(1e-6, weight[j + 1] - weight[j]);
    out.push([lerp(points[j][0], points[j + 1][0], f), lerp(points[j][1], points[j + 1][1], f)]);
  }
  return out;
}
export function script(M, path, { scale, x, y, W, width }) {
  const margin = width * 1.7,
    line = flatten(path).map(p => [x + p[0] * scale, y - p[1] * scale]);
  return resample(
    line.filter(p => p[0] > -margin && p[0] < W + margin),
    M,
    3.4 * scale,
    0.35,
  );
}
// The pen angle drifts a little along the stroke, so the folds breathe.
export function written(out, M, line, { width, nib = 38, sway = 0.06, time = 0, open = 0 }) {
  for (let k = 0; k < M; k++) {
    const s = k / (M - 1),
      a =
        (nib * PI) / 180 +
        open * smooth((s - 0.88) / 0.12) +
        sway * (0.6 * sin(s * 13 - time * 0.55) + 0.4 * sin(s * 29 + time * 0.37));
    lay(out, M, k, line[k][0], line[k][1], cos(a) * width, -sin(a) * width);
  }
}

/* Loops: every run comes back round before it moves on. */
export function loops(out, M, { W, y, radius, pitch, width, nib = 52, time = 0, drift = 0 }) {
  for (let k = 0; k < M; k++) {
    const s = k / (M - 1),
      along = lerp(-radius * 2, W + radius * 2, s),
      p = (along / pitch) * TAU - drift,
      r = radius * (1 + 0.09 * sin(along * 0.006 + 1.3)),
      a = (nib * PI) / 180 + 0.06 * sin(p * 0.5 + time * 0.6);
    lay(out, M, k, along - r * sin(p), y - r * cos(p) * 0.96 + 5 * sin(s * 7 + time * 0.4), cos(a) * width, -sin(a) * width);
  }
}

/* Twist: two ribbons wind together and leave as one. */
export const STRANDS = [
  [0, 1, 2, 3],
  [4, 5, 6, 7, 8],
];
export function twist(out, M, { W, y, amp, pitch, width, time = 0, turn = 0 }) {
  STRANDS.forEach((stripes, n) => {
    const share = stripes.reduce((sum, g) => sum + LANES[g][1], 0);
    let at = -0.5,
      phase = n * PI + turn + time * 0.3,
      last = -120;
    const place = stripes.map(g => {
      const w = LANES[g][1] / share,
        c = at + w / 2;
      at += w;
      return [g, c, w];
    });
    for (let k = 0; k < M; k++) {
      const s = k / (M - 1),
        X = lerp(-120, W + 120, s),
        u = clamp(X / W),
        tight = lerp(1.25, 0.62, u);
      phase += ((X - last) / (pitch * tight)) * TAU;
      last = X;
      const one = smooth((u - 0.7) / 0.22),
        A = amp * lerp(1.12, 0.62, u) * (1 - one),
        z = sin(phase) * (1 - one);
      // The strand in front is drawn slightly later, which is what puts it on top.
      const x = X - z * pitch * 0.085,
        yy = y - cos(phase) * A,
        dx = lerp(width * 0.9, width * 0.34, one),
        dy = lerp(-width * 0.42, -width * 0.92, one);
      for (const [g, c, w] of place) {
        const o = (g * M + k) * 4,
          cc = lerp(c, LANES[g][0], one),
          ww = lerp(w, LANES[g][1], one);
        out[o] = x + dx * cc;
        out[o + 1] = yy + dy * cc;
        out[o + 2] = dx * ww;
        out[o + 3] = dy * ww;
      }
    }
  });
}

/* Prism: one stream in, separated bands out, with real refraction at both faces. */
export const BANDS = [[0], [1, 2, 3], [4, 5, 6], [7, 8]];
export const GLASS = { enter: 0.3, leave: 0.42 }; // where along the ribbon the glass begins and ends
export function glass({ x, y, side, turn }) {
  const r = side / sqrt(3);
  return [-PI / 2, PI / 6, (PI * 5) / 6].map(a => [x + cos(a + turn) * r, y + sin(a + turn) * r]);
}
function trace(corners, from, aim, index) {
  const path = [from];
  let p = from,
    d = aim,
    inside = false,
    skip = -1;
  for (let bounce = 0; bounce < 5; bounce++) {
    let hit = null;
    for (let e = 0; e < 3; e++) {
      if (e === skip) continue;
      const a = corners[e],
        b = corners[(e + 1) % 3],
        ex = b[0] - a[0],
        ey = b[1] - a[1],
        den = d[0] * ey - d[1] * ex;
      if (abs(den) < 1e-9) continue;
      const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den,
        s = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den;
      if (t > 1e-3 && s >= 0 && s <= 1 && (!hit || t < hit.t)) {
        const l = hypot(ex, ey);
        hit = { t, e, n: [ey / l, -ex / l] };
      }
    }
    if (!hit) break;
    p = [p[0] + d[0] * hit.t, p[1] + d[1] * hit.t];
    path.push(p);
    skip = hit.e;
    let { n } = hit,
      c = -(d[0] * n[0] + d[1] * n[1]);
    if (c < 0) {
      n = [-n[0], -n[1]];
      c = -c;
    }
    const ratio = inside ? index : 1 / index,
      q = 1 - ratio * ratio * (1 - c * c);
    if (q < 0)
      d = [d[0] + 2 * c * n[0], d[1] + 2 * c * n[1]]; // total internal reflection
    else {
      const m = ratio * c - sqrt(q);
      d = [ratio * d[0] + m * n[0], ratio * d[1] + m * n[1]];
      inside = !inside;
      if (!inside) break;
    }
  }
  return { path, d };
}
export function prism(out, M, { W, x, y, side, turn, width, spread, gap, slope, middle, time = 0 }) {
  const corners = glass({ x, y, side, turn }),
    aim = [cos(slope), sin(slope)],
    far = [x - side * (0.25 + 2 * aim[0]), y - side * (0.13 + 2 * aim[1])],
    [, hit, exit] = trace(corners, far, aim, 1.5).path,
    kIn = round(M * GLASS.enter),
    kOut = round(M * GLASS.leave);
  // Each thread turns where it meets the glass itself, so at both faces the ribbon is cut along that face.
  const long = hypot(exit[0] - hit[0], exit[1] - hit[1]),
    inside = [(exit[0] - hit[0]) / long, (exit[1] - hit[1]) / long],
    cut = (corner, d, broad) => {
      const fx = corners[corner][0] - corners[0][0],
        fy = corners[corner][1] - corners[0][1],
        l = broad / abs(fx * d[1] - fy * d[0]);
      return [fx * l, fy * l];
    },
    square = [-aim[1], aim[0]],
    entry = cut(2, aim, 1),
    leave = cut(1, inside, abs(entry[0] * inside[1] - entry[1] * inside[0]));
  const back = hit[0] + 90,
    from = [-90, hit[1] + back * 0.1],
    one = [from[0] + back * 0.42, from[1]],
    two = [hit[0] - aim[0] * back * 0.45, hit[1] - aim[1] * back * 0.45];
  BANDS.forEach((stripes, b) => {
    const { d } = trace(corners, far, aim, 1.42 + b * 0.05),
      share = stripes.reduce((sum, g) => sum + LANES[g][1], 0),
      run = W + 100 - exit[0],
      rise = clamp(d[1] / max(0.2, d[0]), -1.2, 1.2),
      level = middle + (b - 1.5) * gap;
    let at = -0.5;
    for (const g of stripes) {
      const w = LANES[g][1] / share,
        c = at + w / 2;
      at += w;
      for (let k = 0; k < M; k++) {
        let px,
          py,
          ux,
          uy,
          m = 0;
        if (k <= kIn) {
          const s = k / kIn,
            r = 1 - s,
            A = r * r * r,
            B = 3 * r * r * s,
            C = 3 * r * s * s,
            E = s * s * s,
            f = smooth((s - 0.5) * 2);
          px = A * from[0] + B * one[0] + C * two[0] + E * hit[0];
          py = A * from[1] + B * one[1] + C * two[1] + E * hit[1];
          ux = lerp(square[0], entry[0], f);
          uy = lerp(square[1], entry[1], f);
        } else if (k <= kOut) {
          const f = (k - kIn) / (kOut - kIn);
          px = lerp(hit[0], exit[0], f);
          py = lerp(hit[1], exit[1], f);
          ux = lerp(entry[0], leave[0], f);
          uy = lerp(entry[1], leave[1], f);
        } else {
          // Light would keep going straight. Silk leaves at the same angle, then settles into its own lane.
          const s = (k - kOut) / (M - 1 - kOut),
            e = 1 - (1 - s) ** 1.35,
            u = clamp(e / 0.62),
            h0 = 1 - u * u * (3 - 2 * u),
            a = 0.98 + 0.42 * sin((k / M) * 10.5 + b * 1.7 - time * 0.45); // turned over, so red lies on top and no band has to cross another
          px = exit[0] + run * e;
          const lean = run * 0.62 * rise * u * (1 - u) * (1 - u);
          py = exit[1] * h0 + level * (1 - h0) + lean + sin(e * 5.5 - time * 0.6 + b * 1.25) * gap * 0.13 * smooth(e * 2);
          m = smooth(s * 2.6);
          ux = lerp(leave[0], cos(a), m);
          uy = lerp(leave[1], sin(a), m);
        }
        const o = (g * M + k) * 4,
          cx = lerp(LANES[g][0] * width, c * spread, m),
          wide = lerp(LANES[g][1] * width, w * spread, m);
        out[o] = px + ux * cx;
        out[o + 1] = py + uy * cx;
        out[o + 2] = ux * wide;
        out[o + 3] = uy * wide;
      }
    }
  });
}

/* Cloth: the ribbon opened wide enough to carry a picture. */
export function cloth(out, M, { W, y, h, time = 0 }) {
  for (let k = 0; k < M; k++) {
    const x = lerp(-30, W + 30, k / (M - 1));
    lay(out, M, k, x, y + 2.5 * sin(x * 0.009 + time * 0.5), 0, -h);
  }
}

/* Folded: right angles only. A pen held at 45 degrees turns each corner into a fold. */
export function folded(out, M, points, width) {
  const lens = [0];
  for (let i = 1; i < points.length; i++)
    lens.push(lens[i - 1] + hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = lens.at(-1),
    a = width * SQRT1_2;
  let j = 0;
  for (let k = 0; k < M; k++) {
    const t = (total * k) / (M - 1);
    while (j < lens.length - 2 && lens[j + 1] < t) j++;
    const f = (t - lens[j]) / max(1e-6, lens[j + 1] - lens[j]);
    lay(out, M, k, lerp(points[j][0], points[j + 1][0], f), lerp(points[j][1], points[j + 1][1], f), a, -a);
  }
}

/* Hung: follow a simulated strand, gathered in the middle by whatever holds it up. */
export function hung(out, M, nodes, { width, buckle, tilt = 0, time = 0 }) {
  const n = nodes.length / 2;
  for (let k = 0; k < M; k++) {
    const s = k / (M - 1),
      f = s * (n - 1),
      i = min(n - 2, floor(f)),
      t = f - i,
      a = max(0, i - 1) * 2,
      b = i * 2,
      c = (i + 1) * 2,
      d = min(n - 1, i + 2) * 2,
      t2 = t * t,
      t3 = t2 * t;
    const mix = q =>
      0.5 *
      (2 * nodes[b + q] +
        (nodes[c + q] - nodes[a + q]) * t +
        (2 * nodes[a + q] - 5 * nodes[b + q] + 4 * nodes[c + q] - nodes[d + q]) * t2 +
        (3 * nodes[b + q] - nodes[a + q] - 3 * nodes[c + q] + nodes[d + q]) * t3);
    const x = mix(0),
      y = mix(1),
      near = exp(-((max(0, hypot(x - nodes[n - 1], y - nodes[n]) - 60) / (width * 0.95)) ** 2)), // gathered where it passes behind the button
      free = 1.18 + 0.34 * sin(s * 11 - time * 0.7) + 0.16 * sin(s * 23 + time * 0.5),
      angle = lerp(free, PI / 2 + tilt, near),
      w = lerp(width, buckle, near);
    lay(out, M, k, x, y, cos(angle) * w, -sin(angle) * w);
  }
}

// Move from one pose to the next. The change travels along the ribbon from start to end.
const SPREAD = 0.55;
export const wave = (t, s) => glide(t * (1 + SPREAD) - SPREAD * s);
export function blend(out, a, b, t, M, rows = G) {
  for (let k = 0; k < M; k++) {
    const e = wave(t, k / (M - 1));
    for (let g = 0; g < rows; g++) {
      const o = (g * M + k) * 4;
      for (let c = 0; c < 4; c++) out[o + c] = a[o + c] + (b[o + c] - a[o + c]) * e;
    }
  }
}

// Where a later stretch lies over an earlier one, the lower layer falls into shade.
// A stretch only counts once the ribbon has travelled far enough to have come back over itself.
const STEPS = 5,
  row = new Float32Array(STEPS);
export function occlude(shade, M, p, width, { strands = [[0, G - 1]], amount = 1, apart = 1.15 } = {}) {
  const stride = strands.length > 1 ? 4 : 3,
    reach = width * 0.5,
    limit = reach + width * 0.55,
    drop = width * 0.1,
    clear = width * apart;
  const lines = strands.map(([a, b]) => {
    const c = new Float32Array(M * 5);
    let run = 0;
    for (let k = 0; k < M; k++) {
      const i = (a * M + k) * 4,
        j = (b * M + k) * 4,
        x0 = p[i] - p[i + 2] / 2,
        y0 = p[i + 1] - p[i + 3] / 2,
        x1 = p[j] + p[j + 2] / 2,
        y1 = p[j + 1] + p[j + 3] / 2,
        o = k * 5;
      c[o] = (x0 + x1) / 2;
      c[o + 1] = (y0 + y1) / 2;
      c[o + 2] = x1 - x0;
      c[o + 3] = y1 - y0;
      if (k) run += hypot(c[o] - c[o - 5], c[o + 1] - c[o - 4]);
      c[o + 4] = run;
    }
    return c;
  });
  strands.forEach(([a, b], n) => {
    const me = lines[n],
      first = LANES[a][0] - LANES[a][1] / 2,
      span = LANES[b][0] + LANES[b][1] / 2 - first;
    let from = 0;
    const read = u => {
      const i = min(STEPS - 2, floor(u));
      return 255 * lerp(1, lerp(row[i], row[i + 1], u - i), amount);
    };
    for (let k = 0; k < M; k += stride) {
      const o = k * 5,
        here = me[o + 4];
      while (from < M && me[from * 5 + 4] - here < clear) from++;
      for (let s = 0; s < STEPS; s++) {
        const u = s / (STEPS - 1) - 0.5,
          px = me[o] + u * me[o + 2],
          py = me[o + 1] + u * me[o + 3] - drop;
        let near = 1;
        for (let m = 0; m < lines.length; m++) {
          const it = lines[m],
            own = m === n;
          for (let q = own ? from : k + 3; q < M; q += 3) {
            const i = q * 5,
              ex = px - it[i],
              ey = py - it[i + 1];
            if (ex > limit || ex < -limit || ey > limit || ey < -limit) continue;
            const wx = it[i + 2],
              wy = it[i + 3],
              t = clamp((ex * wx + ey * wy) / (wx * wx + wy * wy + 1e-6), -0.5, 0.5);
            let d = hypot(ex - t * wx, ey - t * wy) / reach;
            if (own) d += 1 - smooth((it[i + 4] - here - clear) / clear);
            if (d < near) near = d;
          }
        }
        row[s] = smooth(near);
      }
      for (let g = a; g <= b; g++) {
        const u0 = ((LANES[g][0] - LANES[g][1] / 2 - first) / span) * (STEPS - 1),
          lo = read(max(0, u0)),
          hi = read(min(STEPS - 1, u0 + (LANES[g][1] / span) * (STEPS - 1))),
          o = (g * M + k) * 4,
          w = k ? shade[o - stride * 4] : lo,
          x = k ? shade[o - stride * 4 + 1] : hi;
        for (let z = 1; z <= stride; z++) {
          const q = o - (stride - z) * 4;
          if (q < g * M * 4) continue;
          shade[q] = w + ((lo - w) * z) / stride;
          shade[q + 1] = x + ((hi - x) * z) / stride;
        }
        if (k + stride >= M)
          for (let z = k; z < M; z++) {
            const q = (g * M + z) * 4;
            shade[q] = lo;
            shade[q + 1] = hi;
          }
      }
    }
  });
}
