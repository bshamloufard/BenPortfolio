// The ribbon hung from both sides of the screen, running through whatever carries it in the middle.
// Each half is a slack curve plus its first few standing waves, like a plucked string. Every wave is a damped spring solved
// exactly, so the silk swings and folds softly, never crumples, and moves alike at any refresh rate.

const { PI, cos, exp, hypot, max, sin, sqrt } = Math,
  WAVES = 8;

// Moves [place, speed] towards a target for dt seconds. w: how fast. z: how calm; 1 would not swing at all.
function spring(s, to, w, z, dt) {
  const r = sqrt(1 - z * z),
    d = w * r,
    e = exp(-z * w * dt),
    c = cos(d * dt),
    k = sin(d * dt),
    x = s[0] - to,
    v = s[1];
  s[0] = to + e * (x * (c + (z / r) * k) + (v * k) / d);
  s[1] = e * (v * (c - (z / r) * k) - ((x * w) / r) * k);
}

export class Swag {
  constructor(half = 28) {
    this.half = half;
    this.count = half * 2 + 1;
    this.at = new Float32Array(this.count * 2);
    this.clock = 0;
    this.reset();
  }
  reset() {
    this.sides = null;
  }
  // ends: where it leaves the screen. hold: the left and right edges of whatever carries it.
  // depth: how far it hangs down, as a share of its width. floor: where it comes to rest.
  update(dt, ends, hold, depth, floor) {
    const { at, half, count } = this,
      span = n => max(40, hypot(hold[n][0] - ends[n][0], hold[n][1] - ends[n][1]));
    this.sides ||= [0, 1].map(n => ({
      span: span(n),
      sag: [depth * span(n), 0],
      was: hold[n],
      speed: [0, 0],
      waves: Array.from({ length: WAVES }, () => [
        [0, 0],
        [0, 0],
      ]),
    }));
    this.clock += dt;
    this.sides.forEach((side, n) => {
      const end = ends[n],
        tip = hold[n];
      if (dt) {
        // Reeled in or paid out, the ribbon keeps most of its depth.
        spring(side.sag, depth * sqrt(span(n) * side.span), 8, 0.5, dt);
        for (const c of [0, 1]) {
          const speed = (tip[c] - side.was[c]) / dt,
            kick = (speed - side.speed[c]) * (c ? 1 : 0.25); // cloth swings up and down more than along itself
          side.speed[c] = speed;
          // Whatever the end does, the rest is slow to follow: that lag, split into waves.
          side.waves.forEach((wave, i) => {
            const w = i + 1;
            wave[c][1] -= (kick * 2 * (w % 2 ? 1 : -1)) / (PI * w);
            spring(wave[c], 0, 4.4 * w, 0.17 + 0.05 * w, dt);
          });
        }
        side.was = tip;
      }
      const sag = side.sag[0] * (1 + 0.05 * sin(this.clock * 0.9 + n * 2)),
        drift = 3 * sin(this.clock * 1.3 + n);
      for (let i = 0; i < half; i++) {
        const s = i / (half - 1),
          o = (n ? count - 1 - i : i) * 2;
        let x = end[0] + (tip[0] - end[0]) * s,
          y = end[1] + (tip[1] - end[1]) * s + 4 * s * (1 - s) * sag + drift * sin(2 * PI * s);
        side.waves.forEach(([a, b], i) => {
          const share = sin((i + 1) * PI * s);
          x += a[0] * share;
          y += b[0] * share;
        });
        const room = floor - y;
        at[o] = x;
        at[o + 1] = i === half - 1 ? tip[1] : floor - (room + hypot(room, 14)) / 2; // lands softly
      }
    });
    at[half * 2] = (hold[0][0] + hold[1][0]) / 2;
    at[half * 2 + 1] = (hold[0][1] + hold[1][1]) / 2;
    return at;
  }
}
