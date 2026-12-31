// A real <button>, kept in the air by the network from b3n.ai/thrustify.
// flight.wasm holds the 240 Hz physics and the inference code; pilot.bin holds the learned weights.
// It is drawn as it is over there: a plain bar, nozzles that fold out when it has flying to do, and fire in halftone.

import { clamp } from './poses.js';

const PX = 144,
  { abs, ceil, cos, exp, floor, hypot, max, min, PI, round, sign, sin, sqrt } = Math;
const POWER = 0,
  GRAB = 4,
  RELEASE = 5,
  RESIZE = 6,
  THROW = 8,
  FLING = 10;
// Where the fire leaves each jet, in pixels from the middle, and which way it blows, in degrees clockwise from the right.
const JETS = [
  [-62, 33, 90],
  [62, 33, 90],
  [-62, -33, 270],
  [62, -33, 270],
  [-81, 11, 210],
  [81, 11, 330],
  [-81, -11, 150],
  [81, -11, 30],
];
const nozzle = ([x, y], n) =>
  n < 4
    ? `<g class="up" transform="translate(${x} ${24 * sign(y)}) scale(1 ${sign(y)})"><path d="M-5 2H5L7 9H-7Z"/></g>`
    : `<g class="side" transform="translate(${72 * sign(x)} ${15 * sign(y)}) scale(${sign(x)} ${sign(y)})"><path d="M2 5L12.5 2L5.5-10L2-5Z"/></g>`;
// The simulated button stands on a small foot, so it comes to rest leaning by two degrees.
const PARTS = `<svg viewBox="-96 -48 192 96" aria-hidden="true">${JETS.map(nozzle).join('')}<path class="foot" d="M-72 24h5v5h-5Z"/></svg>`;
const REACH = 96, // the longest flame, in pixels
  CELL = 4, // one dot of the halftone
  FIRE = [368, 280];

export class Flight {
  constructor(button) {
    this.button = button;
    this.label = button.querySelector('span');
    this.ready = false;
    this.debt = 0;
    this.x = this.y = this.angle = 0;
    this.on = true;
    this.busy = false; // somebody set it off, and it has not come to rest yet
    this.rest = this.out = this.time = 0;
    this.area = [320, 320];
    button.insertAdjacentHTML('afterbegin', `<canvas aria-hidden="true"></canvas>${PARTS}`);
    this.fire = button.querySelector('canvas').getContext('2d');
    this.listen();
  }
  async load(wasmUrl, pilotUrl) {
    const [code, weights] = await Promise.all(
      [wasmUrl, pilotUrl].map(url =>
        fetch(url).then(r => {
          if (!r.ok) throw new Error(`${url}: ${r.status}`);
          return r.arrayBuffer();
        }),
      ),
    );
    const { exports } = (await WebAssembly.instantiate(code, {})).instance,
      pilot = new Float32Array(weights);
    new Float32Array(exports.memory.buffer, exports.weights(), pilot.length).set(pilot);
    this.wasm = exports;
    exports.init(...this.area);
    this.ready = true;
  }
  resize(w, h) {
    this.area = [min(16000, max(160, w)), min(16000, max(160, h))];
    if (this.ready) this.wasm.event(RESIZE, ...this.area, 0, 0);
  }
  send(kind, x = 0, y = 0, z = 0, w = 0) {
    if (this.ready) this.wasm.event(kind, x, y, z, w);
  }
  use() {
    this.busy = this.ready;
    this.rest = 0;
    this.onuse?.();
  }
  toggle() {
    this.on = !this.on;
    this.send(POWER);
    this.label.textContent = this.on ? 'Turn off AI' : 'Turn on AI';
    this.button.classList.toggle('is-off', !this.on);
    this.use();
  }
  // Advance the simulation. cx and cy are the middle of the airspace.
  update(dt, cx, cy) {
    if (!this.ready) return this.place(cx, cy);
    this.debt = min(this.debt + dt * 240, 24);
    const steps = floor(this.debt);
    this.debt -= steps;
    if (steps) this.wasm.step(steps);
    // The physics runs in whole steps of 1/240 s. Whatever is left of the frame is carried on at the present speed.
    const s = new Float32Array(this.wasm.memory.buffer, this.wasm.read(), 24),
      ahead = this.debt / 240;
    this.x = s[0] + s[3] * ahead;
    this.y = s[1] + s[4] * ahead;
    this.angle = s[2] + s[5] * ahead;
    this.time += dt;
    const moving = hypot(s[3], s[4]) + abs(s[5]),
      unrest = this.on ? moving + 3 * hypot(s[0], s[1]) : moving,
      flying = this.on && unrest > (this.flying ? 0.03 : 0.25);
    if (flying !== this.flying) this.button.classList.toggle('is-flying', (this.flying = flying));
    // The nozzles take a moment to fold out, and only then is there fire.
    this.out = flying ? this.out + dt : 0;
    const effort = clamp(unrest) * clamp(this.out / 0.045 - 1);
    this.burn(JETS.map((_, n) => clamp(s[16 + n] * effort) ** 1.5));
    this.rest = unrest < 0.03 ? this.rest + dt : 0;
    if (this.rest > 1) this.busy = false;
    this.place(cx, cy);
  }
  // Squares on a grid that turns with the button. The hotter, the larger, and from red through yellow to white.
  burn(power) {
    const { fire } = this,
      { canvas } = fire,
      [w, h] = FIRE,
      lit = power.some(p => p > 0.02);
    if (!lit && !this.lit) return;
    this.lit = lit;
    const k = min(2, devicePixelRatio || 1),
      wide = round(w * k);
    if (canvas.width !== wide) [canvas.width, canvas.height] = [wide, round(h * k)];
    fire.setTransform(k, 0, 0, k, (w * k) / 2, (h * k) / 2);
    fire.clearRect(-w / 2, -h / 2, w, h);
    JETS.forEach(([x, y, angle], n) => {
      const p = power[n];
      if (p < 0.02) return;
      const dx = cos((angle * PI) / 180),
        dy = sin((angle * PI) / 180),
        length = REACH * (0.16 + 0.84 * p) * (1 + 0.07 * sin(this.time * 61 + x)),
        side = REACH * (0.09 + 0.09 * p),
        reach = ceil(length / 2 / CELL) + 5,
        column = floor((x + (dx * length) / 2) / CELL),
        row = floor((y + (dy * length) / 2) / CELL);
      for (let i = column - reach; i <= column + reach; i++)
        for (let j = row - reach; j <= row + reach; j++) {
          const px = (i + 0.5) * CELL - x,
            py = (j + 0.5) * CELL - y,
            along = (px * dx + py * dy) / length;
          if (along < -0.02 || along > 1) continue;
          const across = (py * dx - px * dy) / (side * (0.7 + p * sin(PI * min(1, along * 1.5)))),
            shocks = 1 + 0.4 * p * cos((along * length) / (0.075 * REACH)),
            heat = exp(-across * across) * (1 - along) * (0.5 + 2 * p) * shocks,
            size = CELL * sqrt(1 - exp(-1.7 * heat));
          if (size < CELL * 0.18) continue;
          fire.fillStyle = heat > 1.35 ? '#fff' : heat > 0.62 ? '#ffb21c' : '#ff4a12';
          fire.fillRect(x + px - size / 2, y + py - size / 2, size, size);
        }
    });
  }
  place(cx, cy) {
    this.cx = cx;
    this.cy = cy;
    this.px = cx + this.x * PX;
    this.py = cy - this.y * PX;
  }
  draw(x, y, size) {
    this.button.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${(-this.angle).toFixed(4)}rad) scale(${size.toFixed(3)})`;
  }
  // The ribbon runs through the button like a buckle: these are the middles of its two short sides.
  get hold() {
    const x = 62 * cos(this.angle),
      y = -62 * sin(this.angle);
    return [
      [this.px - x, this.py - y],
      [this.px + x, this.py + y],
    ];
  }

  listen() {
    const { button } = this;
    let grip = null;
    const at = e => {
      const r = button.parentElement.getBoundingClientRect();
      return { x: (e.clientX - r.left - this.cx) / PX, y: (this.cy - e.clientY + r.top) / PX, time: e.timeStamp };
    };
    const release = e => {
      if (!grip) return;
      const { moved, samples } = grip;
      grip = null;
      button.classList.remove('is-held');
      if (!moved) {
        if (e) this.toggle();
        return;
      }
      const end = e && at(e),
        v = end && velocity(samples, end);
      if (v) this.send(FLING, v.x, v.y);
      else this.send(RELEASE);
      this.use();
    };
    button.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button) return;
      button.setPointerCapture(e.pointerId);
      const start = at(e),
        dx = start.x - this.x,
        dy = start.y - this.y,
        c = cos(this.angle),
        s = sin(this.angle);
      grip = {
        id: e.pointerId,
        start,
        moved: false,
        samples: [start],
        hold: [max(-0.5, min(0.5, c * dx + s * dy)), max(-0.166, min(0.166, -s * dx + c * dy))],
      };
    });
    button.addEventListener('pointermove', e => {
      if (grip?.id !== e.pointerId) return;
      const p = at(e);
      grip.samples.push(p);
      if (grip.samples.length > 64) grip.samples.shift();
      if (!grip.moved && hypot(p.x - grip.start.x, p.y - grip.start.y) * PX > (e.pointerType === 'mouse' ? 6 : 11)) {
        grip.moved = true;
        button.classList.add('is-held');
      }
      if (!grip.moved) return;
      this.send(GRAB, p.x, p.y, ...grip.hold);
      this.use();
    });
    button.addEventListener('pointerup', e => {
      if (grip?.id === e.pointerId) release(e);
    });
    for (const type of ['pointercancel', 'lostpointercapture']) button.addEventListener(type, () => release());
    button.addEventListener('click', e => {
      if (e.detail === 0) this.toggle();
    }); // keyboard and assistive tech
    button.addEventListener('keydown', e => {
      const push = { ArrowLeft: [-3, 0.8], ArrowRight: [3, 0.8], ArrowUp: [0, 3], ArrowDown: [0, -3] }[e.key];
      if (push) {
        e.preventDefault();
        e.stopPropagation();
        this.send(THROW, ...push);
        this.use();
      }
    });
  }
}

// Speed of the hand over the last few frames; a pause before letting go means a gentle drop.
function velocity(samples, end) {
  const last = samples.at(-1);
  if (end.time - last.time > 32) return;
  let first = last;
  for (let i = samples.length - 1; i >= 0; i--) {
    const age = end.time - samples[i].time;
    if (age > 64) break;
    first = samples[i];
    if (age >= 24) break;
  }
  const ms = end.time - first.time,
    span = hypot(end.x - first.x, end.y - first.y);
  if (ms < 4 || span * PX < 3 || (span * 1000) / ms < 0.75) return;
  const scale = min(1000 / ms, 6 / span);
  return { x: (end.x - first.x) * scale, y: (end.y - first.y) * scale };
}
