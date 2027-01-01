// What lies under the paper: cast covers, drawn as height maps. Red is the part that stands still (rim, name),
// green marks where that part is, blue is the part that turns. Nothing here has a colour of its own.
const TAU = Math.PI * 2;
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// what is written around each cover, and how far in each of its rings reaches (as a share of the radius)
export const COVERS = {
  ben: { rim: 'PLATFORMS AND INFRASTRUCTURE  ·  BERKELEY, CALIFORNIA  ·  ', rings: [.2, .34, .485, .63, .745, .86] },
  valkai: { rim: 'VALKAI  ·  MEMBER OF TECHNICAL STAFF  ·  SAN FRANCISCO  ·  2026  ·  ', rings: [.24, .45, .65, .84] },
  ramp: { rim: 'RAMP  ·  SOFTWARE ENGINEERING  ·  SAN FRANCISCO  ·  2026  ·  ', rings: [.84] },
  amazon: { rim: 'AMAZON  ·  SOFTWARE ENGINEERING  ·  SUNNYVALE  ·  2025  ·  ', rings: [.84] },
  bair: { rim: 'BERKELEY AI RESEARCH  ·  UNDERGRADUATE RESEARCHER  ·  SINCE 2025  ·  ', rings: [.84] },
  resume: { rim: '', rings: [] }, github: { rim: '', rings: [] }, linkedin: { rim: '', rings: [] }, email: { rim: '', rings: [] },
  roblox: { rim: 'ROBLOX  ·  CREATOR SINCE 2015  ·  MORE THAN 2 MILLION VISITS  ·  ', rings: [.84] },
};

export function drawPlate(kind, R, scale, pad, font) {
  const size = Math.round((R + pad) * 2 * scale), c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, size, size); x.translate(size / 2, size / 2); x.scale(scale, scale);
  const CH = { f: (h) => `rgb(${h},0,0)`, m: (h) => `rgb(0,${h},0)`, t: (h) => `rgb(0,0,${h})` }, OFF = { f: '#0ff', m: '#f0f', t: '#ff0' };
  const put = (ch, h, path) => { // set one channel to h inside a path
    x.beginPath(); path(x);
    x.globalCompositeOperation = 'multiply'; x.fillStyle = OFF[ch]; x.fill('evenodd');
    if (h > 0) { x.globalCompositeOperation = 'lighter'; x.fillStyle = CH[ch](Math.round(h * 255)); x.fill('evenodd'); }
  };
  const ring = (a, b) => (p) => { p.arc(0, 0, b, 0, TAU); p.moveTo(a, 0); p.arc(0, 0, a, 0, TAU); };
  const sector = (a, b, t0, t1, p) => { p.moveTo(Math.cos(t0) * a, Math.sin(t0) * a); p.lineTo(Math.cos(t0) * b, Math.sin(t0) * b); p.arc(0, 0, b, t0, t1); p.lineTo(Math.cos(t1) * a, Math.sin(t1) * a); p.arc(0, 0, a, t1, t0, true); p.closePath(); };
  const write = (str, r, px, weight = 500) => { // letters cast around the rim, evenly spaced to close the circle
    x.font = `${weight} ${px}px ${font}`; x.textBaseline = 'alphabetic'; x.textAlign = 'center'; x.globalCompositeOperation = 'lighter'; x.fillStyle = x.strokeStyle = CH.f(255); x.lineWidth = px * (kind === 'ben' ? .035 : .05) + .35; x.lineJoin = 'round';
    const s = [...str], w = s.map((k) => (k === ' ' ? px * .3 : x.measureText(k).width)), sum = w.reduce((a, b) => a + b, 0), gap = (TAU * r - sum) / s.length;
    let at = 0; s.forEach((k, i) => { const a = (at + w[i] / 2) / r - Math.PI / 2; at += w[i] + gap; if (k === ' ') return; x.save(); x.rotate(a + Math.PI / 2); x.translate(0, -r); x.fillText(k, 0, 0); x.strokeText(k, 0, 0); x.restore(); });
  };

  const coins = {
    resume: ['M-4.6 6.2V-6.2h6l3.2 3.2v9.2z', 'M-2 -1.6h4 M-2 1h4 M-2 3.6h2.4'], github: ['M-3.6 -2.6v5.2 M3.9 -2.2c0 3.4-7.5 1.6-7.5 4.9', 0, [[-3.6, -4.6], [3.9, -4.2], [-3.6, 4.6]]],
    linkedin: ['M-4.4 -1.2v6.4 M-.6 5.2v-6.4 M-.6 1.6c0-3.9 5-4 5-.3v3.9', 0, [[-4.4, -4.6]]], email: ['M-6.2 -4.3h12.4v8.6h-12.4z M-6 -4l6 4.7 6-4.7'],
  };
  if (coins[kind]) {
    const [main, thin, dots = []] = coins[kind], k = R / 12.6; put('m', 1, ring(0, R)); put('f', 1, ring(R - 1.7, R)); for (let i = 0; i < 40; i++) put('f', .8, (p) => sector(R - 4, R - 2.4, (i / 40) * TAU, ((i + .5) / 40) * TAU, p));
    x.scale(k, k); x.globalCompositeOperation = 'lighter'; x.strokeStyle = x.fillStyle = CH.f(255); x.lineJoin = 'round'; x.lineCap = 'round'; x.lineWidth = 1.7; x.stroke(new Path2D(main)); if (thin) { x.lineWidth = 1.3; x.stroke(new Path2D(thin)); } for (const [a, b] of dots) { x.beginPath(); x.arc(a, b, 2, 0, TAU); x.fill(); }
    return c;
  }

  // the rim every cover shares
  const rimIn = .865 * R;
  put('m', 1, ring(rimIn, R));
  put('f', 1, ring(R - 2.6, R)); put('f', .5, ring(R - 5.4, R - 3.9)); put('f', 1, ring(rimIn, rimIn + 1.8));
  const px = R * (kind === 'ben' ? .064 : .082); write(COVERS[kind].rim, rimIn + (R - 5 - rimIn - px * .72) / 2 + .6, px);

  ({
    ben() {
      const r = COVERS.ben.rings.map((k) => k * R);
      for (const k of r.slice(0, 5)) put('t', 1, ring(k - .8, k + .8));
      // knurled edge
      for (let i = 0, n = 120; i < n; i++) put('t', i % 5 ? 1 : .45, (p) => sector(r[4] + 5, r[5] - 5, (i / n) * TAU, ((i + .52) / n) * TAU, p));
      // one byte after another: this ring spells b3n.ai in ones and zeros, twice
      const bits = [...'b3n.ai'].flatMap((k) => [...k.charCodeAt(0).toString(2).padStart(8, '0')].map(Number)), n = bits.length * 2;
      for (let i = 0; i < n; i++) { const on = bits[i % bits.length], t0 = ((i + .1) / n) * TAU, t1 = ((i + .9) / n) * TAU, a = r[3] + 5, b = r[4] - 5, m = (a + b) / 2; if (on) put('t', 1, (p) => sector(a, b, t0, t1, p)); else put('t', .7, (p) => sector(m - 1.2, m + 1.2, t0, t1, p)); }
      // rhombs, two rows, each with a boss
      for (let k = 0; k < 2; k++) { const a = r[2] + 4, b = r[3] - 4, h = (b - a) / 2, rr = a + h * (k + .5), N = 44; for (let i = 0; i < N; i++) { const t = ((i + k * .5) / N) * TAU, w = (rr * TAU) / N * .46; x.save(); x.rotate(t); put('t', .95, (p) => { p.moveTo(rr - h * .46, 0); p.lineTo(rr, -w); p.lineTo(rr + h * .46, 0); p.lineTo(rr, w); p.closePath(); }); put('t', .25, (p) => p.arc(rr, 0, 1.7, 0, TAU)); x.restore(); } }
      // arcs that follow one another, like jobs on workers
      for (let row = 0; row < 4; row++) { const a = r[1] + 4 + row * ((r[2] - r[1] - 8) / 4), b = a + (r[2] - r[1] - 8) / 4 * .58; let t = rnd() * 2; const end = t + TAU - .06; while (t < end) { const w = Math.min(end - t, .07 + .5 * rnd() ** 2); put('t', rnd() < .7 ? 1 : .5, (p) => sector(a, b, t, t + w, p)); t += w + .05; } }
      // and the hub
      for (let i = 0; i < 36; i++) put('t', i % 3 ? .55 : 1, (p) => sector(r[0] + 3, r[1] - (i % 3 ? 9 : 4), ((i + .2) / 36) * TAU, ((i + .8) / 36) * TAU, p));
      // the name, on a bar that holds it all together
      const h = R * .158, w = Math.sqrt(rimIn * rimIn - h * h);
      const bar = (q) => (p) => { p.moveTo(-Math.sqrt(rimIn ** 2 - q * q), -q); p.lineTo(Math.sqrt(rimIn ** 2 - q * q), -q); p.arc(0, 0, rimIn, -Math.asin(q / rimIn), Math.asin(q / rimIn)); p.lineTo(-Math.sqrt(rimIn ** 2 - q * q), q); p.arc(0, 0, rimIn, Math.PI - Math.asin(q / rimIn), Math.PI + Math.asin(q / rimIn)); p.closePath(); };
      put('m', 1, bar(h)); put('f', 1, (p) => p.rect(-w, -h, w * 2, 1.9)); put('f', 1, (p) => p.rect(-w, h - 1.9, w * 2, 1.9));
      for (const s of [-1, 1]) for (const v of [-1, 1]) put('f', 1, (p) => p.arc(s * (w - R * .045), v * (h - R * .045), R * .012, 0, TAU)); // rivets
      const px = R * 2 * .1075; x.globalCompositeOperation = 'lighter'; x.fillStyle = CH.f(255); x.font = `500 ${px}px ${font}`; x.textAlign = 'center'; x.letterSpacing = -.035 * px + 'px'; x.textBaseline = 'alphabetic'; x.fillText('Ben Shamloufard', -.0175 * px, px * .352); x.letterSpacing = '0px';
    },
    valkai() { // a tile for every user's memory, no two alike
      const r = COVERS.valkai.rings.map((k) => k * R);
      for (let k = 0; k < 3; k++) {
        const a = r[k] + 3, b = r[k + 1] - 3, N = [12, 20, 28][k], G = 5; put('t', .8, ring(r[k] - .7, r[k] + .7));
        for (let i = 0; i < N; i++) { const pick = [...Array(15)].map(() => rnd() < .58); for (let u = 0; u < G; u++) for (let v = 0; v < G; v++) { if (!pick[Math.min(u, G - 1 - u) * 5 + v]) continue; const t0 = (i + .1 + (u / G) * .8) / N, t1 = (i + .1 + ((u + 1) / G) * .8) / N; put('t', 1, (p) => sector(a + ((b - a) * v) / G, a + ((b - a) * (v + 1)) / G + .25, t0 * TAU, t1 * TAU + .004, p)); } }
      }
      for (let i = 0; i < 16; i++) put('t', 1, (p) => sector(r[0] * .34, r[0] - 5, ((i + .22) / 16) * TAU, ((i + .78) / 16) * TAU, p));
    },
    ramp() { // centroids, packed the way a sunflower packs its seeds
      const n = 330, k = (R * .835) / Math.sqrt(n);
      for (let i = 1; i < n; i++) { const a = i * 2.399963, d = k * Math.sqrt(i), s = k * (.4 + .2 * Math.sqrt(i / n)) * (i % 21 === 0 ? 1.3 : 1); put('t', 1, (p) => p.arc(Math.cos(a) * d, Math.sin(a) * d, s, 0, TAU)); if (i % 21 === 0) put('t', .2, (p) => p.arc(Math.cos(a) * d, Math.sin(a) * d, s * .42, 0, TAU)); }
    },
    amazon() { // one trace, read from the middle out: every span sits on the one that called it
      const L = 6, a0 = R * .15, step = (R * .845 - a0) / L;
      const span = (l, t0, t1) => {
        if (l >= L || t1 - t0 < .025) return; put('t', [1, .5, .9, .4, 1, .6][l], (p) => sector(a0 + l * step + 1.1, a0 + (l + 1) * step - 1.4, t0, t1, p));
        const parts = [...Array(t1 - t0 > 2 ? 6 : t1 - t0 > .7 ? 3 : t1 - t0 > .2 ? 2 : 1)].map(() => .35 + rnd()), sum = parts.reduce((a, b) => a + b, 0); let t = t0;
        for (const k of parts) { const w = (k / sum) * (t1 - t0); if (rnd() < .98 - l * .05) span(l + 1, t + .004, t + w * (.84 + .16 * rnd()) - .008); t += w; }
      };
      span(0, 0, TAU * .97); put('t', 1, (p) => p.arc(0, 0, a0 - 5, 0, TAU)); put('t', 0, (p) => p.arc(0, 0, a0 - 9, 0, TAU));
    },
    bair() { // a street seen all the way round, the world pulled up into a little planet
      const g = R * .33; put('t', 1, ring(g - 2, g));
      for (let i = -6; i <= 6; i++) { const q = (i / 6.5) * g; put('t', .6, (p) => p.rect(q - .7, -Math.sqrt(Math.max(0, g * g - q * q)), 1.4, 2 * Math.sqrt(Math.max(0, g * g - q * q)))); put('t', .6, (p) => p.rect(-Math.sqrt(Math.max(0, g * g - q * q)), q - .7, 2 * Math.sqrt(Math.max(0, g * g - q * q)), 1.4)); }
      let t = 0; while (t < TAU - .12) {
        const w = Math.min(TAU - t - .01, .16 + .2 * rnd()), tall = R * (.15 + .3 * rnd()), top = g + 3 + tall;
        if (rnd() < .24) { x.save(); x.rotate(t + w / 2); put('t', 1, (p) => p.rect(g + 2, -1.4, R * .1, 2.8)); put('t', 1, (p) => p.ellipse(g + R * .19, 0, R * .1, R * .062, 0, 0, TAU)); for (let i = 0; i < 6; i++) put('t', .3, (p) => p.arc(g + R * (.13 + .12 * rnd()), R * .07 * (rnd() - .5), 1.5, 0, TAU)); x.restore(); }
        else {
          put('t', 1, (p) => sector(g + 3, top, t + .012, t + w - .012, p)); if (rnd() < .5) { const m = t + w / 2; put('t', .62, (p) => { p.moveTo(Math.cos(t + .012) * (top + 1.6), Math.sin(t + .012) * (top + 1.6)); p.lineTo(Math.cos(m) * (top + R * .075), Math.sin(m) * (top + R * .075)); p.lineTo(Math.cos(t + w - .012) * (top + 1.6), Math.sin(t + w - .012) * (top + 1.6)); p.closePath(); }); }
          const cols = Math.max(1, Math.round(w / .075)), rows = Math.max(1, Math.floor(tall / 11)); for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const u = t + .012 + ((w - .024) * (i + .24)) / cols, v = t + .012 + ((w - .024) * (i + .76)) / cols; put('t', .05, (p) => sector(g + 3 + (tall * (j + .25)) / rows, g + 3 + (tall * (j + .74)) / rows, u, v, p)); }
        }
        t += w + .012;
      }
    },
    roblox() { // cubes
      const s = R * .118, dx = s * Math.sqrt(3) / 2; x.save(); x.beginPath(); x.arc(0, 0, R * .845, 0, TAU); x.clip();
      for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) { const cx = (i + (j & 1) * .5) * dx * 2, cy = j * s * 1.5; if (Math.hypot(cx, cy) > R) continue; const P = [[0, -s], [dx, -s / 2], [dx, s / 2], [0, s], [-dx, s / 2], [-dx, -s / 2]].map(([a, b]) => [cx + a * .93, cy + b * .93]), o = [cx, cy]; const quad = (h, ...v) => put('t', h, (p) => { v.forEach((q, n) => (n ? p.lineTo(...q) : p.moveTo(...q))); p.closePath(); }); quad(.1, o, P[5], P[0], P[1]); quad(.5, o, P[5], P[4], P[3]); quad(1, o, P[1], P[2], P[3]); put('t', 1, (p) => p.ellipse(cx, cy - s * .47, s * .34, s * .2, 0, 0, TAU)); }
      x.restore();
    },
  })[kind]();
  return c;
}
