// The timeline, drawn as a second length of the same ribbon. Read left to right it runs back in time,
// so a stripe stops where that place joined the story, and the oldest stretch is plain silk.

import * as P from './poses.js';

const { abs, min, max } = Math,
  { clamp, lerp, smooth } = P;
const JOINED = { madder: '#valkai', weld: '#ramp', saffron: '#amazon', indigo: '#berkeley' },
  M = 240;
// Same order of stripes, wider ones, so they still read at this size.
const SHARES = [0.17, 0.12, 0.05, 0.12, 0.05, 0.12, 0.05, 0.15, 0.17],
  LANES = SHARES.map((share, i) => [SHARES.slice(0, i).reduce((a, b) => a + b, 0) + share / 2 - 0.5, share]),
  THREADS = SHARES.map(share => max(2, Math.round(share * 24)));

export class Dial {
  constructor(element) {
    this.element = element;
    this.list = element.querySelector('ol');
    this.links = [...element.querySelectorAll('a')];
    this.count = this.links.length;
    this.lift = new Float32Array(this.count);
    this.until = Object.fromEntries(
      Object.entries(JOINED).map(([dye, hash]) => [dye, this.links.findIndex(link => link.hash === hash) + 1]),
    );
    this.hover = -1;
    this.peek = -1; // the stop that has the focus
    this.open = this.look = [0, 0]; // how far the opening, and the strip on a phone, are from the present stop, and their speed
    this.listen();
  }
  attach(silk) {
    this.ribbon = silk.ribbon(THREADS, M, innerWidth < 700 ? 1 : 2, true); // on a phone the points are already close together
    this.ribbon.shadow = 0.22;
  }
  layout(view) {
    const { narrow, W } = view,
      box = this.list.getBoundingClientRect(),
      top = this.element.offsetTop;
    this.view = view;
    this.pitch = narrow ? 96 : box.width / this.count;
    this.start = narrow ? W / 2 - 48 : parseFloat(getComputedStyle(this.list).left);
    this.y = top + 14;
    this.slim = 9;
    this.full = 19;
  }
  // The story has jumped by this many stops. The timeline travels there.
  leap(by) {
    this.open = [this.open[0] + by, this.open[1]];
    this.look = [this.look[0] + by, this.look[1]];
  }
  draw(at, dyes, dt, calm) {
    const { ribbon: r, view, pitch, count } = this,
      now = Math.round(at);
    if (now !== this.now) {
      this.now = now;
      this.peek = -1;
      this.links.forEach((link, i) => {
        if (i === now) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
    }
    // On a phone most stops are out of sight. The strip moves just far enough to show the one that has the focus.
    const room = view.W / 2 / pitch - 0.6,
      gap = view.narrow && this.peek >= 0 ? this.peek - at : 0,
      want = gap - clamp(gap, -room, room);
    this.open = calm ? [0, 0] : P.spring(...this.open, 11, dt);
    this.look = calm ? [want, 0] : P.spring(...this.look, 11, dt, want);
    const opening = at + this.open[0],
      shift = view.narrow ? at + this.look[0] : 0;
    if (view.narrow) this.list.style.setProperty('--at', shift.toFixed(4));
    const x0 = this.start - shift * pitch,
      a = max(-20, x0),
      b = min(view.W + 20, x0 + pitch * count);
    for (let i = 0; i < count; i++) {
      const goal = i === this.hover ? 0.55 : 0;
      this.lift[i] += (goal - this.lift[i]) * (calm ? 1 : 1 - Math.exp(-dt * 16));
    }
    for (let k = 0; k < M; k++) {
      const x = lerp(a, b, k / (M - 1)),
        u = (x - x0) / pitch,
        rise = i => smooth((u - i + 0.1) / 0.2) * (1 - smooth((u - i - 0.9) / 0.2));
      let open = rise(opening);
      const i = clamp(Math.floor(u), 0, count - 1);
      for (const n of [i - 1, i, i + 1]) if (this.lift[n]) open = max(open, rise(n) * this.lift[n]);
      const h = lerp(this.slim, this.full, open);
      const cut = h * 0.55;
      const mean = [0, 0, 0];
      P.STRIPES.forEach(([name], g) => {
        const [lane, share] = LANES[g],
          n = (g * M + k) * 4;
        r.pose[n] = x + cut * lane;
        r.pose[n + 1] = this.y - h * lane;
        r.pose[n + 2] = cut * share;
        r.pose[n + 3] = -h * share;
        const until = this.until[name] ?? 0,
          there = name === 'silk' ? 1 : max(1 - smooth((u - until) / 0.05 + 0.5), smooth((u - count + 1) / 0.05 + 0.5)),
          o = (g * M + k) * 4;
        for (let c = 0; c < 3; c++) {
          const v = lerp(dyes.silk[c], dyes[name][c], there);
          r.ink[o + c] = v;
          mean[c] += v * share;
        }
        r.ink[o + 3] = 255;
      });
      r.ink.set([...mean, 255], (P.G * M + k) * 4);
    }
  }
  listen() {
    const { element, links } = this;
    let grip = null,
      dragged = false;
    element.addEventListener('focusin', e => {
      if (grip) return; // pressed, so it is in sight already
      this.peek = links.indexOf(e.target);
      this.onpeek?.();
    });
    element.addEventListener('focusout', () => {
      this.peek = -1;
      this.onpeek?.();
    });
    // Browsers also scroll the strip by themselves, which would part the names from the ribbon.
    element.addEventListener('scroll', () => element.scrollTo(0, 0));
    links.forEach((link, i) => {
      link.addEventListener('pointerenter', e => {
        if (e.pointerType === 'mouse') this.hover = i;
      });
      link.addEventListener('pointerleave', () => {
        this.hover = -1;
      });
      link.addEventListener('click', e => {
        e.preventDefault();
        if (!dragged) this.onpick?.(i);
      });
      link.draggable = false;
    });
    element.addEventListener('pointerdown', e => {
      if (e.isPrimary && !e.button) {
        grip = { id: e.pointerId, x: e.clientX, y: e.clientY, from: this.position() };
        dragged = false;
      }
    });
    element.addEventListener('pointermove', e => {
      if (grip?.id !== e.pointerId) return;
      const dx = e.clientX - grip.x;
      // Sideways moves along the story. Up and down is an ordinary swipe, even when a thumb starts it down here.
      if (!dragged && abs(dx) > 8 && abs(dx) > abs(e.clientY - grip.y)) {
        dragged = true;
        element.setPointerCapture(e.pointerId);
        this.onscrub?.(true);
      }
      if (dragged) this.onmove?.(clamp(grip.from + (dx / this.pitch) * (this.view.narrow ? -1 : 1), 0, this.count - 1));
    });
    for (const type of ['pointerup', 'pointercancel'])
      element.addEventListener(type, e => {
        if (grip?.id === e.pointerId) {
          grip = null;
          if (dragged) {
            this.onscrub?.(false);
            setTimeout(() => {
              dragged = false;
            }, 0);
          }
        }
      });
  }
}
