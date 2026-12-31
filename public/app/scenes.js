// How the ribbon lies on each screen, how it is dyed there, and what your hand does to it.
// The screens themselves are the <section class="scene"> elements in index.html, in order. A section that is not
// described below still works: if it has a <div class="prints">, those pictures or videos are woven into the ribbon.
// With motion switched off (calm), things stand as they would end up, and no time passes except while a scene is busy
// with something you set off yourself.

import * as P from './poses.js';
import { Swag } from './strand.js';
import { Snake } from './snake.js';

const { min, max, sin, exp, round, floor, ceil, PI } = Math,
  TAU = PI * 2,
  { clamp, lerp, smooth, glide } = P;
const OWN = P.STRIPES.map(([name]) => name);

// A quantity you can push by hand. It carries on when you let go, then returns to its own slow pace.
class Spin {
  constructor(idle = 0, friction = 1.6) {
    this.x = 0;
    this.v = idle;
    this.idle = idle;
    this.friction = friction;
    this.held = false;
  }
  turn(dt, live = 1) {
    if (this.held) return;
    this.v += (this.idle * live - this.v) * (1 - exp(-this.friction * dt));
    this.x += this.v * dt;
  }
}

export function createScenes({ M, flight, sections, random }) {
  // dye(g, s) says which two dyes stripe g holds at s (0 to 1 along the ribbon), and the mix.
  const mix = { a: 'silk', b: 'silk', t: 0 },
    dye = (a, b = a, t = 0) => {
      mix.a = a;
      mix.b = b;
      mix.t = t;
    };
  const own = g => dye(OWN[g]);

  const now = {
    id: 'now',
    occ: {},
    pull: true,
    dye: own,
    layout(R, v) {
      // Upright screens give the lettering the full width; wide ones let it run behind the words.
      const upright = R.h > v.W * 0.62,
        flat = v.H < 520,
        k = upright
          ? min(v.W / 560, (R.h + 26) / 420)
          : flat
            ? (R.y1 - 4) / 392
            : min((v.H - 110) / 412, (v.W * 0.66) / 530, (R.y1 - 46) / 282);
      this.width = 58 * k;
      this.line = P.script(M, P.LETTERS, {
        scale: k,
        x: v.W * 0.5 - (upright ? 192 : 176) * k,
        y: v.narrow
          ? R.y0 + 268 * k + 6 + max(0, R.h - 380 * k) * 0.35
          : upright
            ? R.cy + 85 * k
            : flat
              ? 10 + 276 * k
              : 14 + 276 * k + 18,
        W: v.W,
        width: 58,
      });
      this.occ.width = this.width;
    },
    pose(out, time) {
      P.written(out, M, this.line, { width: this.width, time });
    },
  };

  const swag = new Swag();
  const thrustify = {
    id: 'thrustify',
    occ: {},
    firm: 1,
    pull: false,
    dye: own,
    layout(R, v) {
      this.width = clamp(R.h * 0.19, 40, 88);
      this.occ.width = this.width;
      // It hovers within a hundredth of a pixel of this spot, so on a whole pixel its edges are sharp.
      const dots = devicePixelRatio || 1,
        whole = v => round(v * dots) / dots;
      this.cx = whole(v.W / 2);
      this.cy = whole(R.y0 + R.h * 0.46);
      flight.resize(v.W - 24, R.h - 8);
      const out = this.width * 0.8;
      this.ends = [
        [-out, R.y0 + R.h * 0.34],
        [v.W + out, R.y0 + R.h * 0.22],
      ];
      const half = v.W / 2 - 40,
        sag = min(150, R.h * 0.34, half * 0.42);
      this.depth = sag / half;
      this.floor = R.y1 - this.width * 0.5;
      swag.reset();
    },
    enter(calm) {
      if (!calm) flight.send(8, -2.6, 2.2);
    },
    get busy() {
      return flight.busy;
    },
    update(dt, live) {
      if (live) flight.update(dt, this.cx, this.cy);
      else flight.place(this.cx, this.cy);
      swag.update(live ? dt : 0, this.ends, flight.hold, this.depth, this.floor);
    },
    pose(out, time) {
      P.hung(out, M, swag.at, { width: this.width, buckle: 34, tilt: flight.angle, time });
    },
  };

  const valkai = {
    id: 'valkai',
    occ: {},
    lively: true,
    spin: new Spin(0.22),
    front: 0,
    layout(R, v) {
      const h = min(R.h, v.W * 0.62);
      this.o = { W: v.W, y: R.cy, radius: h * 0.385, pitch: h * (v.narrow ? 0.335 : 0.345), width: h * (v.narrow ? 0.165 : 0.15) };
      this.occ.width = this.o.width;
    },
    enter() {
      this.front = 0;
    },
    // What an agent remembers builds up: each run is dyed a little deeper than the last.
    dye(g, s) {
      const t = smooth((this.front - s) / 0.55);
      if (OWN[g] === 'silk') dye('silk', 'madder', t);
      else if (OWN[g] === 'madder') dye('madder', 'silk', t);
      else dye(OWN[g], OWN[g] === 'indigo' ? 'iron' : 'silk', t);
    },
    update(dt, live, calm) {
      this.spin.turn(dt, live);
      if (live) this.front = calm ? 1.6 : min(1.6, this.front + dt * 0.42);
    },
    pose(out, time) {
      P.loops(out, M, { ...this.o, time, drift: this.spin.x });
    },
    drag(dx) {
      const d = (dx / this.o.pitch) * TAU;
      this.spin.x += d;
      return d;
    },
  };

  const ramp = {
    id: 'ramp',
    occ: { strands: P.STRANDS, amount: 0.85 },
    lively: true,
    spin: new Spin(0.5),
    layout(R, v) {
      const h = min(R.h, v.W * 0.66);
      this.o = { W: v.W, y: R.cy, amp: h * 0.3, pitch: h * (v.narrow ? 0.8 : 0.98), width: h * 0.235 };
      this.occ.width = this.o.width * 0.9;
    },
    dye(g, s) {
      if (g < 4) dye(g === 1 ? 'iron' : 'weld');
      else dye(g === 7 ? 'weld' : 'silk');
    },
    update(dt, live) {
      this.spin.turn(dt, live);
    },
    pose(out) {
      P.twist(out, M, { ...this.o, turn: this.spin.x });
    },
    drag(dx) {
      const d = (-dx / this.o.pitch) * TAU;
      this.spin.x += d;
      return d;
    },
  };

  const BANDS = ['madder', 'saffron', 'weld', 'indigo'];
  const amazon = {
    id: 'amazon',
    occ: null,
    weave: [0, 0.42, 0, 0, 1],
    spin: new Spin(0, 3),
    corners: null,
    layout(R, v) {
      const side = min(R.h * (v.narrow ? 0.92 : 1.0), v.W * (v.narrow ? 0.62 : 0.4));
      this.o = {
        W: v.W,
        x: v.W * (v.narrow ? 0.37 : 0.35),
        y: R.cy + side * 0.144,
        middle: R.cy + R.h * 0.03,
        side,
        width: side * (v.narrow ? 0.19 : 0.17),
        spread: side * (v.narrow ? 0.34 : 0.29),
        gap: R.h * (v.narrow ? 0.225 : 0.215),
        slope: -0.3,
      };
    },
    dye(g, s) {
      const band = BANDS[P.BANDS.findIndex(b => b.includes(g))];
      dye(OWN[g], band, smooth((s - P.GLASS.enter - 0.02) / (P.GLASS.leave - P.GLASS.enter - 0.02)));
    },
    update(dt) {
      if (!this.spin.held) {
        this.spin.v += (-this.spin.x * 5 - this.spin.v * 3) * dt;
        this.spin.x += this.spin.v * dt;
      }
      this.spin.x = clamp(this.spin.x, -0.21, 0.21);
    },
    pose(out, time) {
      const turn = this.spin.x + 0.015 * sin(time * 0.5);
      P.prism(out, M, { ...this.o, turn, time });
      this.corners = P.glass({ ...this.o, turn });
    },
    drag(dx, dy) {
      const d = (dx + dy * 0.4) * 0.0026;
      this.spin.x += d;
      return d;
    },
  };

  // The ribbon opened out wide enough to carry the pictures in a section's <div class="prints">.
  // For each picture, optionally: the point to centre on (x, y), how much of its width to show (on a phone, on a wide
  // screen), and its exposure: an exponent, then the values that weave as solid dye and as bare silk.
  const woven = (el, views = []) => {
    const pictures = [...el.querySelectorAll('.prints > *')].map((print, n) => ({
        src: print.src,
        video: print.tagName === 'VIDEO',
        aspect: print.getAttribute('width') / print.getAttribute('height') || 16 / 9,
        x: 0.5,
        y: 0.5,
        curve: [0.62, 0.12, 0.8],
        ...views[n],
      })),
      film = pictures.some(p => p.video),
      cloth = el.dataset.dye || 'cloth';
    return {
      id: el.id,
      occ: null,
      weave: [1, 0.42, 1, 0, 1],
      spin: new Spin(film ? 0 : 0.009, 2),
      tint: 0,
      pictures,
      picture: 0,
      before: -1,
      swap: 0,
      layout(R, v) {
        this.o = { W: v.W, y: R.cy, h: R.h };
        this.frame = [v.W / 2, R.cy, v.W, R.h];
        this.W = v.W;
        this.tall = R.h / v.W;
        this.narrow = v.narrow;
      },
      dye() {
        dye(cloth);
      },
      // A picture is always woven in from the left: over bare silk when you arrive, over the last one when you change it.
      enter() {
        this.start();
      },
      start(before = -1) {
        this.before = before;
        this.swap = 0;
      },
      show(n) {
        if (n === this.picture) return;
        const before = this.picture;
        this.picture = n;
        this.start(before);
      },
      update(dt, live, calm) {
        this.spin.turn(dt, live);
        if (film && !this.spin.held) this.spin.x *= exp(-dt * 1.6);
        this.tint += ((this.spin.held ? 1 : 0) - this.tint) * (calm ? 1 : 1 - exp(-dt * (this.spin.held ? 7 : 0.9)));
        this.weave[3] = smooth(this.tint);
        if (pictures[this.picture].texture) this.swap = calm ? 1 : min(1, this.swap + dt / 1.3);
      },
      look({ x, y, share, aspect }) {
        const span = share?.[this.narrow ? 0 : 1] ?? 0.92 * min(1, 1 / (this.tall * aspect));
        return [x + this.spin.x * span, span, y, aspect];
      },
      get sheet() {
        const now = pictures[this.picture],
          pair = [pictures[this.before] || { ...now, texture: null }, now];
        return {
          frame: this.frame,
          swap: glide(this.swap),
          looks: pair.map(p => this.look(p)),
          curves: pair.map(p => p.curve),
          photos: pair.map(p => p.texture),
        };
      },
      pose(out, time) {
        P.cloth(out, M, { ...this.o, time });
      },
      drag(dx) {
        const d = -dx / this.W;
        this.spin.x += d;
        return d;
      },
    };
  };
  const VIEWS = { berkeley: [{ y: 0.46 }, { x: 0.52, y: 0.47, share: [0.2, 0.34], curve: [0.31, 0.3, 0.75] }] };

  // Anything else gets one long easy wave.
  const drift = ({ id }) => ({
    id,
    occ: {},
    pull: true,
    dye: own,
    layout(R, v) {
      this.width = clamp(R.h * 0.24, 40, 110);
      this.occ.width = this.width;
      this.line = Array.from({ length: M }, (_, k) => {
        const x = lerp(-90, v.W + 90, k / (M - 1)),
          t = x / v.W;
        return [x, R.cy + sin(t * 5.2 - 0.6) * R.h * 0.22];
      });
    },
    pose(out, time) {
      P.written(out, M, this.line, { width: this.width, time, nib: 58, sway: 0.22 });
    },
  });

  // Left alone, it plays itself. Take over and the ribbon starts undyed: every piece brings a stripe back,
  // in the order those places joined the story.
  const EARNED = { indigo: 1, saffron: 2, weld: 3, madder: 4 };
  const snake = new Snake(12, 7, random);
  const games = {
    id: 'games',
    occ: {},
    firm: 1,
    weave: [0, 0.42, 0, 0, 0.8],
    snake,
    shown: 4,
    // The board is ruled by the page: it is as wide as the words, and on larger screens it shares the timeline's columns.
    layout(R, v) {
      const wide = v.W - v.left - v.right,
        high = R.h - 6,
        parts = v.narrow ? 1 : 8,
        about = v.narrow ? 32 : clamp(min(R.h / 9, v.W / 18), 34, 76),
        cols = parts * max(1, ceil(wide / parts / about - 0.4), ceil((wide / parts / high) * 5)),
        cell = (this.cell = wide / cols);
      snake.resize(cols, floor(high / cell));
      this.x = v.left + cell / 2;
      this.y = R.cy - (snake.rows * cell) / 2 + cell / 2;
      this.width = cell * 0.86;
      this.occ.width = this.width;
    },
    enter() {
      if (!snake.manual) snake.reset();
    },
    dye(g) {
      const name = OWN[g];
      dye('silk', name, name === 'silk' ? 0 : smooth(this.shown - EARNED[name] + 1));
    },
    get busy() {
      return snake.manual && !snake.over;
    },
    update(dt, live, calm) {
      if (live) snake.update(dt);
      const goal = snake.manual ? min(4, snake.eaten) : 4;
      this.shown += (goal - this.shown) * (calm ? 1 : 1 - exp(-dt * 6));
    },
    at([c, r]) {
      return [this.x + c * this.cell, this.y + r * this.cell];
    },
    pose(out) {
      P.folded(
        out,
        M,
        snake.line().map(c => this.at(c)),
        this.width,
      );
    },
    // Its dots stand between the lanes, so the ribbon never runs over one.
    get board() {
      const { cell } = this;
      return { x: this.x - cell, y: this.y - cell, w: (snake.cols + 1) * cell, h: (snake.rows + 1) * cell, cell };
    },
    get bead() {
      const [x, y] = this.at(snake.food),
        next = ['indigo', 'saffron', 'weld', 'madder'][snake.eaten % 4];
      return { x, y, size: this.cell * 0.34, dye: next };
    },
  };

  const contact = {
    id: 'contact',
    occ: {},
    pull: true,
    dye: own,
    layout(R, v) {
      const k = min(R.h / 332, R.w / 340);
      this.width = 50 * k;
      this.line = P.script(M, P.AT, { scale: k, x: v.W * 0.5 - 58 * k, y: R.cy + 36 * k, W: v.W, width: 50 });
      this.occ.width = this.width;
    },
    pose(out, time) {
      P.written(out, M, this.line, { width: this.width, time, sway: 0.05 });
    },
  };

  const drawn = { now, thrustify, valkai, ramp, amazon, games, contact },
    scenes = sections.map(el => drawn[el.id] || (el.querySelector('.prints') ? woven(el, VIEWS[el.id]) : drift(el)));
  // Work out a scene's colour for every stripe and sample.
  const paint = (scene, buffer, dyes) => {
    for (let g = 0; g < P.G; g++)
      for (let k = 0; k < M; k++) {
        scene.dye(g, k / (M - 1));
        const a = dyes[mix.a],
          b = dyes[mix.b],
          t = mix.t,
          o = (g * M + k) * 3;
        buffer[o] = a[0] + (b[0] - a[0]) * t;
        buffer[o + 1] = a[1] + (b[1] - a[1]) * t;
        buffer[o + 2] = a[2] + (b[2] - a[2]) * t;
      }
  };
  return { scenes, paint, ...drawn };
}
