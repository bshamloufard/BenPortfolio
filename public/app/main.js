// One pinned screen, one ribbon. Scrolling chooses the scene; the ribbon moves from pose to pose.

import { Silk, LIGHTING } from './silk.js';
import * as P from './poses.js';
import { createScenes } from './scenes.js';
import { Flight } from './flight.js';
import { Dial } from './dial.js';
import { Ripple } from './ripple.js';

const { abs, exp, sqrt, cos, sin, min, max, round, floor, hypot, PI } = Math,
  { clamp, lerp, smooth, glide } = P;
const root = document.documentElement,
  $ = q => document.querySelector(q),
  $$ = (q, el = document) => [...el.querySelectorAll(q)];
const stage = $('.stage'),
  track = $('.track'),
  canvas = $('.silk'),
  surface = $('.surface'),
  flyer = $('.flyer'),
  bead = $('.bead'),
  board = $('.board');
const store = (key, value) => {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* The choice still applies to this visit. */
  }
};
const prefersDark = matchMedia('(prefers-color-scheme: dark)'),
  prefersCalm = matchMedia('(prefers-reduced-motion: reduce)');
const isDark = () => (root.dataset.theme || (prefersDark.matches ? 'dark' : 'light')) === 'dark';
const isCalm = () => (root.dataset.motion ? root.dataset.motion === 'paused' : prefersCalm.matches);

/* ---------- The parts ---------- */
const M = innerWidth < 700 ? 400 : 640,
  G = P.G,
  SIZE = M * G * 4,
  FAR = 1 / (M - 1);
const sections = $$('.scene'),
  captions = sections.map(el => ({ el, at: 0 })),
  flight = new Flight(flyer),
  dial = new Dial($('.dial'));
const { scenes, paint, thrustify, amazon, games } = createScenes({ M, flight, sections }),
  LAST = scenes.length - 1,
  cloths = scenes.filter(scene => scene.pictures);
const poseA = new Float32Array(SIZE),
  poseB = new Float32Array(SIZE),
  goal = new Float32Array(SIZE),
  left = new Float32Array(SIZE),
  aimed = new Float32Array(SIZE), // where the silk was heading a frame ago
  silkPose = new Float32Array(SIZE),
  rush = new Float32Array(SIZE);
const inkA = new Float32Array(M * G * 3),
  inkB = new Float32Array(M * G * 3),
  ink = new Float32Array(M * G * 3),
  inkLeft = new Float32Array(M * G * 3);
const { snake } = games;
const ripple = new Ripple(M),
  PLAIN = [0, 0.42, 0, 0, 0];
const view = {},
  pointer = { x: 0, y: 0, vx: 0, vy: 0, over: false },
  light = [0, 0];
let silk,
  ribbon,
  dyes,
  weave = [...PLAIN],
  weaveLeft = [...PLAIN],
  step = 700,
  at = 0,
  speed = 0,
  jump = 1,
  born = 0,
  time = 0,
  lastScroll = -1e9,
  lastTop = 0,
  scrub = false,
  frozen = false,
  held = null,
  focus = null,
  focusing = 0,
  awake = 0,
  last = 0,
  queued = 0,
  first = true,
  quality = 1,
  strain = 0,
  up = false,
  placed = false;

const colour = name => {
  const n = parseInt(getComputedStyle(root).getPropertyValue(`--${name}`).trim().slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
function mixDyes() {
  const dark = isDark();
  dyes = Object.fromEntries(['silk', 'madder', 'saffron', 'weld', 'indigo', 'iron', 'cloth'].map(name => [name, colour(name)]));
  const part = name => colour(name).map(v => v / 255);
  if (silk)
    silk.theme = {
      back: part('back'),
      silk: part('silk'),
      ground: part('ground'),
      ...LIGHTING[dark ? 'dark' : 'light'],
    };
  root.classList.toggle('is-dark', dark);
  $$('meta[name=theme-color]').forEach(meta => {
    meta.content = getComputedStyle(root).getPropertyValue('--ground').trim();
  });
  const button = $('[data-switch=theme]');
  button.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} theme`);
}
function build() {
  silk = new Silk(canvas);
  silk.coarse = quality < 1;
  dial.attach(silk);
  ribbon = silk.ribbon(M < 500 ? P.threads(120, 7) : P.threads(168, 11), M);
  mixDyes();
  view.W = 0;
  for (const { pictures } of cloths)
    for (const picture of pictures) if (picture.source) picture.texture = silk.picture(picture.source);
}

/* ---------- Measuring ---------- */
// Fine threads need pixels. Ordinary screens are drawn larger and scaled down, within a budget of about five megapixels.
const density = () => {
  const { W, L, narrow } = view,
    real = devicePixelRatio || 1;
  return max(0.6, quality * (narrow ? min(real, 3) : min(2, max(real, sqrt(5.2e6 / (W * L))))));
};
// Words that do not fit on one screen (very large text, a very small window) get an ordinary page instead.
function raise() {
  root.classList.add('staged');
  const top = $('.top').offsetHeight + 40;
  up = captions.every(({ el }) => el.offsetTop >= top);
  if (!up) root.classList.remove('staged');
  $$('button.dyed').forEach(handle => {
    handle.disabled = !up; // the plain page shows every picture, so there is nothing to choose
  });
  // The browser's own jump to a #section must not move a screen that stays put.
  const from = stage.getBoundingClientRect().top;
  $$('.scene, .scene [id]').forEach(el => {
    el.style.scrollMarginTop = up ? `${el.getBoundingClientRect().top - from}px` : '';
  });
  return up;
}
function measure() {
  if (!raise()) return;
  const W = stage.clientWidth,
    H = stage.clientHeight,
    L = canvas.clientHeight;
  if (!W || !H) return;
  const narrow = W < 700,
    header = $('.top').offsetHeight,
    gap = narrow || H < 520 ? 10 : 22;
  const { paddingLeft, paddingRight } = getComputedStyle(captions[0].el);
  Object.assign(view, { W, H, L, narrow, left: parseFloat(paddingLeft), right: parseFloat(paddingRight) });
  const before = step;
  step = clamp(H * 0.88, 520, 900);
  track.style.setProperty('--steps', LAST);
  silk.resize(W, L, density());
  scenes.forEach((scene, i) => {
    const y0 = header + (narrow ? 2 : 0),
      y1 = max(y0 + 90, captions[i].el.offsetTop - gap);
    scene.region = { y0, y1, w: W, h: y1 - y0, cy: (y0 + y1) / 2 };
    scene.layout(scene.region, view);
  });
  dial.layout(view);
  // Facts that scroll sideways can be reached and scrolled from the keyboard.
  $$('.facts').forEach(list => {
    if (list.scrollWidth > list.clientWidth + 1) list.tabIndex = 0;
    else list.removeAttribute('tabindex');
  });
  // Turning the phone, zooming or resizing the window keeps you on the same screen.
  if (placed && step !== before) {
    scrollTo({ top: round(at) * step, behavior: 'instant' });
    lastTop = scrollY;
  }
  first = true;
  wake();
}

/* ---------- Where we are ---------- */
// 1 when a scene is on screen, 0 when it is not (or not on the page at all).
const nearness = (scene, reach) => {
  const n = scenes.indexOf(scene);
  return n < 0 ? 0 : clamp(1 - abs(at - n) * reach);
};
const scrolled = () => clamp(scrollY / step, 0, LAST);
// Each scene rests for a while before the next one starts.
const settle = p => {
  const i = floor(p);
  return i + clamp((p - i - 0.18) / 0.64);
};
function leap(to) {
  left.set(silkPose);
  inkLeft.set(ink);
  weaveLeft = [...weave];
  jump = 0;
  dial.leap(at - to);
  at = to;
  speed = 0;
}
function go(i, { smoothly = true } = {}) {
  i = clamp(i, 0, LAST);
  if (smoothly && !first && i !== at) leap(i);
  scrollTo({ top: i * step, behavior: 'instant' });
  lastScroll = -1e9;
  wake();
}

/* ---------- One frame ---------- */
function frame(now, must) {
  cancelAnimationFrame(queued); // whoever asks for a frame, there is only ever one loop
  queued = 0;
  const wait = now - last,
    dt = clamp(wait / 1000, 0.001, 0.05),
    calm = isCalm(),
    busy =
      held ||
      scrub ||
      jump < 1 ||
      born < 1 ||
      abs(speed) > 0.002 ||
      now < awake ||
      scenes[round(at)].firm ||
      scenes[round(at)].lively;
  if (!busy && !calm && !must && wait < 30) return wake(); // at rest the silk only breathes, so half the frames will do
  // A device that has not kept up for a second or two gets fewer pixels and plainer curves, not fewer frames.
  if (busy && wait < 1200) {
    strain = clamp(strain + (wait > 42 ? min(4, wait / 42) : -1.5), 0, 30);
    if (strain === 30 && quality > 0.45) {
      quality *= 0.72;
      strain = 0;
      silk.coarse = true;
      silk.resize(view.W, view.L, density());
    }
  }
  last = now;
  if (view.W !== stage.clientWidth || view.H !== stage.clientHeight) {
    measure();
    if (!up) return;
  }
  if (!calm) time += dt;

  // Position along the story: follows the scroll, and eases to the nearest scene when it stops.
  const p = settle(scrolled()),
    resting = now - lastScroll > 140 && !scrub,
    to = resting ? round(p) : p;
  if (first || calm) {
    at = calm ? round(p) : to;
    speed = 0;
  } else if (abs(to - at) > 1.25) leap(round(to));
  else {
    [at, speed] = P.spring(at, speed, 15, dt, to);
    if (abs(at - to) < 4e-4 && abs(speed) < 0.004) {
      at = to;
      speed = 0;
    }
  }
  if (jump < 1) jump = calm ? 1 : min(1, jump + dt / 1.05);
  if (born < 1) born = calm ? 1 : min(1, born + dt / 2.1);

  const i = min(LAST, floor(at)),
    j = min(LAST, i + 1),
    t = at - i,
    A = scenes[i],
    B = scenes[j],
    near = t < 0.5 ? A : B;
  scenes.forEach((scene, n) => {
    const live = clamp(1.25 - abs(at - n) * 2.5);
    if (live > 0 && !scene.live) scene.enter?.(calm);
    scene.live = live;
    if (abs(at - n) < 1) scene.update?.(calm && !held && (frozen || !scene.busy) ? 0 : dt, live, calm);
  });

  A.pose(poseA, time);
  paint(A, inkA, dyes);
  let aim = poseA;
  if (t > 0) {
    B.pose(poseB, time);
    paint(B, inkB, dyes);
    P.blend(goal, poseA, poseB, t, M);
    aim = goal;
  }
  if (jump < 1) {
    P.blend(goal, left, aim, jump, M);
    aim = goal;
  }
  follow(aim, first || calm ? 1 : lerp(A.firm || 0, B.firm || 0, t) ** 4 * (jump < 1 ? 0 : 1), dt);
  lay(dt, calm);

  // Dye travels with the pose.
  focusing += ((focus ? 1 : 0) - focusing) * (calm ? 1 : 1 - exp(-dt * 9));
  const quiet = focusing > 0.002 && (focus || quietly);
  for (let k = 0; k < M; k++) {
    const e = t > 0 ? P.wave(t, k * FAR) : 0,
      f = jump < 1 ? P.wave(jump, k * FAR) : 1;
    let r = 0,
      g0 = 0,
      b = 0;
    for (let g = 0; g < G; g++) {
      const o = (g * M + k) * 3,
        q = (g * M + k) * 4,
        share = P.STRIPES[g][1],
        hush = quiet && P.STRIPES[g][0] !== quiet ? focusing * 0.94 : 0;
      for (let c = 0; c < 3; c++) {
        let v = inkA[o + c];
        if (e) v += (inkB[o + c] - v) * e;
        if (f < 1) v = inkLeft[o + c] + (v - inkLeft[o + c]) * f;
        ink[o + c] = v;
        if (hush) v += (dyes.silk[c] - v) * hush;
        ribbon.ink[q + c] = v;
        if (c === 0) r += v * share;
        else if (c === 1) g0 += v * share;
        else b += v * share;
      }
      ribbon.ink[q + 3] = 255;
    }
    const q = (G * M + k) * 4;
    ribbon.ink[q] = r;
    ribbon.ink[q + 1] = g0;
    ribbon.ink[q + 2] = b;
    ribbon.ink[q + 3] = 255;
  }
  const wa = A.weave || PLAIN,
    wb = B.weave || PLAIN;
  weave = wa.map((v, n) => {
    const x = lerp(v, wb[n], smooth(t));
    return jump < 1 ? lerp(weaveLeft[n], x, smooth(jump)) : x;
  });
  ribbon.weave = weave;
  const over = near.occ || A.occ || B.occ,
    depth =
      lerp(A.occ ? 1 : 0, B.occ ? 1 : 0, t) *
      (A.occ && B.occ && A.occ.strands !== B.occ.strands ? 0.35 + 0.65 * abs(2 * t - 1) : 1) *
      (1 - weave[0]) *
      (over?.amount ?? 1);
  if (over && depth > 0.02)
    P.occlude(ribbon.shade, M, ribbon.pose, lerp(A.occ?.width || B.occ.width, B.occ?.width || A.occ.width, t), {
      strands: over.strands,
      amount: depth,
    });
  else ribbon.shade.fill(255);

  ribbon.to = lerp(1 - (1 - born) ** 2, glide(born), 0.6);
  const cloth = cloths.reduce((best, scene) => (scene.live > (best?.live ?? 0) ? scene : best), null);
  if (cloth) {
    roll(cloth, calm);
    Object.assign(silk, cloth.sheet);
  }
  const lx = pointer.over ? (pointer.x / view.W - 0.5) * 0.9 : sin(time * 0.31) * 0.26,
    ly = pointer.over ? (pointer.y / view.H - 0.5) * 0.7 : cos(time * 0.23) * 0.16,
    ease = calm ? 1 : 1 - exp(-dt * 4);
  light[0] += (lx - light[0]) * ease;
  light[1] += (ly - light[1]) * ease;
  silk.light = light;
  const block = amazon,
    solid = smooth(clamp(nearness(block, 2.2))) * (jump < 1 ? smooth((jump - 0.4) / 0.45) : 1) * smooth((born - 0.4) / 0.4);
  silk.prism = solid > 0 && block.corners ? { corners: block.corners, side: block.o.side, alpha: solid } : null;
  dial.draw(at, dyes, dt, calm);
  silk.render();
  furnish(dt, calm);
  const { id } = scenes[round(at)];
  if (root.dataset.scene !== id) root.dataset.scene = id;
  first = false;
  cloths.forEach(scene => {
    const away = abs(at - scenes.indexOf(scene));
    if (away < 2.5) fetchPicture(scene.pictures[0]);
    if (away < 0.6) scene.pictures.forEach(fetchPicture);
    if (!scene.live) roll(scene, true);
  });
  if (!calm || held || scrub || now < awake || (near.busy && !frozen)) wake();
}
function wake(ms) {
  if (ms) awake = max(awake, performance.now() + ms);
  if (silk && up && !queued && !document.hidden) queued = requestAnimationFrame(frame);
}

// Every point of the ribbon chases its place in the new pose, the far end a little later than the near end.
// Each step is solved exactly for a target that moves steadily, so the silk trails equally at 60 and at 120 frames a second.
function follow(aim, firm, dt) {
  if (firm >= 1) {
    rush.fill(0);
    silkPose.set(aim);
    aimed.set(aim);
    return;
  }
  const loose = (1 - firm) ** (dt * 60);
  for (let k = 0; k < M; k++) {
    const w = lerp(26, 12, k * FAR),
      z = 0.84,
      r = sqrt(1 - z * z),
      d = w * r,
      e = exp(-z * w * dt),
      c = cos(d * dt),
      s = sin(d * dt),
      a = e * (c + (z / r) * s),
      b = (e * s) / d,
      m = ((-e * w) / r) * s,
      n = e * (c - (z / r) * s),
      trail = (2 * z) / w;
    for (let g = 0; g < G; g++)
      for (let o = (g * M + k) * 4, end = o + 4; o < end; o++) {
        const pace = (aim[o] - aimed[o]) / dt,
          behind = trail * pace,
          x = silkPose[o] - aimed[o] + behind,
          v = rush[o] - pace;
        silkPose[o] = aim[o] + (x * a + v * b - behind) * loose;
        rush[o] = (x * m + v * n + pace) * loose;
      }
  }
  aimed.set(aim);
}
// The pose, plus whatever waves your hand has sent along it.
function lay(dt, calm) {
  const out = ribbon.pose;
  out.set(silkPose);
  if (calm && !held) return ripple.still();
  const at = ripple.update(dt, held?.pull && held);
  for (let g = 0; g < G; g++)
    for (let k = 0; k < M; k++) {
      const o = (g * M + k) * 4;
      out[o] += at[k * 2];
      out[o + 1] += at[k * 2 + 1];
    }
}
const spot = k => {
  const p = ribbon.pose,
    a = k * 4,
    b = ((G - 1) * M + k) * 4;
  return [(p[a] - p[a + 2] / 2 + p[b] + p[b + 2] / 2) / 2, (p[a + 1] - p[a + 3] / 2 + p[b + 1] + p[b + 3] / 2) / 2];
};
function brush(x, y, vx, vy) {
  if (weave[0] > 0.5 || scenes[round(at)].firm) return;
  const reach = 84;
  for (let k = 0; k < M; k++) {
    const [px, py] = spot(k),
      d = hypot(px - x, py - y);
    if (d < reach) {
      const f = (1 - d / reach) ** 2 * 0.1;
      ripple.sway[k * 2] += clamp(vx, -1600, 1600) * f;
      ripple.sway[k * 2 + 1] += clamp(vy, -1600, 1600) * f;
    }
  }
}

/* ---------- Words and objects on the stage ---------- */
let quietly = null;
function furnish(dt, calm) {
  const lead = calm ? 0 : view.narrow ? 0.16 : 0.4,
    busy = captions.some((c, i) => abs(at - i) >= 0.5 && c.at > 0.35 && c.at < 1.65);
  captions.forEach((c, i) => {
    const d = at - i,
      want = d <= -1 ? 0 : d >= 1 ? 2 : d < 0 ? clamp((d + 0.5) / 0.5) : 1 + clamp(d / 0.5),
      pace = first || calm ? 9 : dt / 0.3;
    let next = abs(want - c.at) === 2 ? want : c.at + clamp(want - c.at, -pace, pace); // skipped over: never shown
    // The ribbon goes first, and leaving words clear out before new ones arrive.
    if (abs(d) < 0.5 && abs(want - 1) < abs(c.at - 1) && (busy || jump < lead || born < 0.1)) next = c.at;
    if (next === c.at && c.done) return;
    c.at = next;
    c.done = true;
    const { el } = c,
      moving = next > 0 && next < 2 && next !== 1;
    el.classList.toggle('is-near', next > 0 && next < 2);
    el.classList.toggle('is-live', abs(next - 1) < 0.3);
    el.classList.toggle('is-moving', moving);
    if (next !== 1) el.classList.remove('is-arriving');
    if (moving) {
      el.style.setProperty('--from', `${next > 1 ? lerp(-2, 118, next - 1) : -20}%`);
      el.style.setProperty('--to', `${next < 1 ? lerp(-18, 104, next) : 120}%`);
    }
  });
  const here = scene => nearness(scene, 2.4) * (jump < 1 ? smooth((jump - 0.45) / 0.4) : 1) * smooth((born - 0.55) / 0.3),
    show = (el, w) => {
      const v = w.toFixed(3);
      if (el.dataset.w !== v) {
        el.dataset.w = v;
        el.style.opacity = v;
      }
    };
  const f = here(thrustify),
    b = here(games);
  if (f > 0.02) {
    // The button rides on the middle of the silk. Once that has caught up, it is exactly where the button flies.
    const [x, y] = spot(M / 2 - 1),
      [x2, y2] = spot(M / 2);
    flight.draw((x + x2) / 2, (y + y2) / 2, lerp(0.6, 1, glide(f)));
  }
  show(flyer, smooth(f * 2.5 - 0.5));
  flyer.style.pointerEvents = f > 0.5 ? 'auto' : 'none';
  show(board, smooth(b));
  if (b > 0) {
    const o = games.board;
    board.style.cssText = `opacity:${smooth(b).toFixed(3)};left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px;background-size:${o.cell}px ${o.cell}px`;
  }
  show(bead, smooth(b));
  if (b > 0) {
    const { x, y, size, dye } = games.bead,
      beat = calm ? 1 : 1 + 0.09 * sin(time * 5);
    bead.style.cssText = `opacity:${smooth(b).toFixed(3)};width:${size}px;height:${size}px;transform:translate(${x - size / 2}px,${y - size / 2}px) rotate(45deg) scale(${beat.toFixed(3)});background:var(--${dye})`;
  }
  const scene = scenes[round(at)],
    grip = scene === games && playing() ? 'play' : held && !held.pull ? 'held' : scene.drag ? 'drag' : '';
  if (stage.dataset.grip !== grip) stage.dataset.grip = grip;
}
/* ---------- Hands ---------- */
const used = scene => $$('.hint', document.getElementById(scene.id)).forEach(hint => hint.classList.add('is-done'));
function point(e) {
  const box = stage.getBoundingClientRect(),
    x = e.clientX - box.left,
    y = e.clientY - box.top,
    dt = max(4, e.timeStamp - (pointer.time || 0)) / 1000,
    dx = x - pointer.x,
    dy = y - pointer.y,
    fresh = dt < 0.1;
  pointer.vx = fresh ? dx / dt : 0;
  pointer.vy = fresh ? dy / dt : 0;
  pointer.x = x;
  pointer.y = y;
  pointer.time = e.timeStamp;
  return [dx, dy, dt];
}
stage.addEventListener(
  'pointermove',
  e => {
    if (up && e.pointerType === 'mouse' && !held) {
      const [dx, dy] = point(e);
      pointer.over = true;
      if (dx || dy) {
        brush(pointer.x, pointer.y, pointer.vx, pointer.vy);
        if (!isCalm()) wake(1600);
      }
    }
  },
  { passive: true },
);
stage.addEventListener('pointerleave', () => {
  pointer.over = false;
});
surface.addEventListener('pointerdown', e => {
  if (!up || !e.isPrimary || e.button || held) return;
  point(e);
  const scene = scenes[round(at)];
  if (abs(at - round(at)) > 0.3) return;
  if (scene.drag) ((held = { id: e.pointerId, scene, v: 0, far: 0 }), (scene.spin.held = true));
  else if (scene.snake) held = { id: e.pointerId, scene, x: pointer.x, y: pointer.y };
  else {
    let best = 1e9,
      k = 0;
    for (let n = 0; n < M; n++) {
      const [x, y] = spot(n),
        d = hypot(x - pointer.x, y - pointer.y);
      if (d < best) {
        best = d;
        k = n;
      }
    }
    if (best > 80 || scene.firm) return;
    held = { id: e.pointerId, scene, pull: true, k, x: pointer.x, y: pointer.y, by: [0, 0] };
  }
  surface.setPointerCapture(e.pointerId);
  wake(1500);
});
surface.addEventListener('pointermove', e => {
  if (held?.id !== e.pointerId) return;
  const [dx, dy, dt] = point(e);
  wake(1500);
  if (held.pull) {
    const x = pointer.x - held.x,
      y = pointer.y - held.y,
      d = hypot(x, y),
      soft = d ? (220 * (1 - exp(-d / 220))) / d : 0;
    held.by = [x * soft, y * soft];
  } else if (held.scene.snake) {
    const x = pointer.x - held.x,
      y = pointer.y - held.y;
    if (hypot(x, y) > 22) {
      if (held.scene.snake.manual) steer(...(abs(x) > abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)]));
      held.x = pointer.x;
      held.y = pointer.y;
    }
  } else {
    const moved = held.scene.drag(dx, dy);
    held.v += (moved / dt - held.v) * 0.35;
    held.time = e.timeStamp;
    held.far += hypot(dx, dy);
    if (held.far > 60) used(held.scene);
  }
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
  surface.addEventListener(type, e => {
    if (held?.id !== e.pointerId) return;
    const { scene, v, time: when } = held;
    if (scene.drag) {
      scene.spin.held = false;
      scene.spin.v = e.timeStamp - when < 60 ? clamp(v, -14, 14) : 0;
    }
    held = null;
    wake(2500);
  });
// Two fingers sideways on a trackpad do the same as a drag.
let wheeling = 0;
stage.addEventListener(
  'wheel',
  e => {
    if (!up || abs(e.deltaX) < abs(e.deltaY) * 1.2 || e.ctrlKey) return;
    const scene = scenes[round(at)];
    if (!scene.drag) return;
    scene.spin.held = true;
    scene.drag(-e.deltaX * 0.7, 0);
    used(scene);
    wake(800);
    clearTimeout(wheeling);
    wheeling = setTimeout(() => {
      if (!held) {
        scene.spin.held = false;
        scene.spin.v = 0;
      }
    }, 90);
  },
  { passive: true },
);

addEventListener(
  'scroll',
  () => {
    const now = performance.now(),
      moved = scrollY - lastTop;
    lastTop = scrollY;
    if (abs(moved) > 0.5 && lastScroll > 0) {
      used(scenes[0]);
      if (abs(moved) < step && !isCalm())
        for (let k = 0; k < M; k++) ripple.sway[k * 2 + 1] -= clamp(moved, -60, 60) * (0.8 + 0.6 * sin(k * 0.045));
    }
    lastScroll = max(1, now);
    wake(400);
  },
  { passive: true },
);
addEventListener('resize', () => {
  if (silk && !up) measure();
  wake();
});
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  wake();
});

/* ---------- Finding your way ---------- */
const sceneOf = el => scenes.findIndex(({ id }) => el?.closest?.('.scene')?.id === id);
document.addEventListener('click', e => {
  const link = up && e.target.closest('a[href^="#"]');
  if (!link || e.defaultPrevented) return;
  const i = sceneOf(document.getElementById(link.hash.slice(1)));
  if (i < 0) return;
  e.preventDefault();
  visit(i);
});
function visit(i) {
  go(i);
  history.replaceState(null, '', i ? `#${scenes[i].id}` : location.pathname + location.search);
}
dial.position = scrolled;
dial.onpick = visit;
dial.onpeek = () => wake(900);
dial.onscrub = on => {
  scrub = on;
  wake(600);
};
dial.onmove = p => {
  scrollTo({ top: p * step, behavior: 'instant' });
  wake(600);
};
// Tabbing through the page moves the stage, so nothing is ever focused out of sight.
document.addEventListener('focusin', e => {
  if (!up) return;
  const i = sceneOf(e.target);
  if (i >= 0 && i !== round(at)) go(i);
  else if (e.target === flyer) {
    const n = scenes.indexOf(thrustify);
    if (n !== round(at)) go(n);
  }
});
addEventListener('hashchange', () => {
  if (!up) return;
  const i = sceneOf(document.getElementById(location.hash.slice(1)));
  if (i >= 0) go(i);
});
addEventListener('keydown', e => {
  if (!up || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, .facts[tabindex]')) return;
  const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (snake.manual && scenes[round(at)] === games) {
    if (e.key === 'Escape') return play(false);
    if (e.key === 'Enter' && snake.over && e.target === document.body) return play(true); // the hands are still on the keyboard
    if (playing() || e.repeat) {
      if (arrow) {
        e.preventDefault();
        steer(...arrow);
      }
      return;
    }
  }
  if (arrow?.[0] && e.target !== flyer) {
    e.preventDefault();
    visit(round(at) + arrow[0]);
  }
});
$$('.dyed').forEach(link => {
  const on = () => {
      focus = quietly = link.dataset.dye;
      wake(600);
    },
    off = () => {
      focus = null;
      wake(600);
    };
  link.addEventListener('pointerenter', e => {
    if (e.pointerType === 'mouse') on();
  });
  link.addEventListener('pointerleave', off);
  link.addEventListener('focus', on);
  link.addEventListener('blur', off);
});

/* ---------- The game ---------- */
const button = $('.play'),
  score = $('.score'),
  touch = matchMedia('(pointer: coarse)');
let ended = 0;
// Most games end in the middle of a turn. The next key or swipe is still meant for the game, so it does not change the screen.
const playing = () => snake.manual && (!snake.over || performance.now() - ended < 900);
function steer(x, y) {
  frozen = false;
  snake.steer(x, y);
  wake();
}
function play(on) {
  frozen = false;
  snake.reset(on);
  button.closest('.head').classList.toggle('is-playing', on);
  button.textContent = on ? 'Stop' : 'Play this one';
  score.textContent = on
    ? `${touch.matches ? 'Swipe' : 'Use the arrow keys'} to collect four pieces.`
    : 'Four pieces rebuild the ribbon.';
  wake(4000);
}
button?.addEventListener('click', e => {
  if (e.detail) button.blur(); // a pointer started it, so the arrow keys should not put a focus frame around the button
  play(!snake.manual || snake.over);
});
snake.oneat = n => {
  if (snake.manual) score.textContent = n < 4 ? `${4 - n} to go.` : n === 4 ? 'That’s the whole ribbon.' : `${n} pieces.`;
};
snake.onover = (n, manual) => {
  if (manual) {
    ended = performance.now();
    wake(1200);
    button.textContent = 'Play again';
    score.textContent = `${n} ${n === 1 ? 'piece' : 'pieces'}.`;
  } else
    setTimeout(() => {
      if (snake.over && !snake.manual) snake.reset();
    }, 900);
};
snake.onstop = () => play(false); // the board has changed under the game, because the phone was turned

/* ---------- Switches ---------- */
function turn() {
  const next = isDark() ? 'light' : 'dark',
    system = prefersDark.matches ? 'dark' : 'light';
  // Choosing what the system already uses goes back to following it.
  if (next === system) delete root.dataset.theme;
  else root.dataset.theme = next;
  store('ben-theme', next === system ? '' : next);
  mixDyes();
  if (silk && up && queued >= 0) frame(performance.now(), true); // in the new colours before the page is shown again
}
let change;
$('[data-switch=theme]').addEventListener('click', () => {
  if (!document.startViewTransition || isCalm()) return turn();
  change = document.startViewTransition(turn);
  change.ready.catch(() => {}); // cut short before it was on screen
});
// While the colours change, a picture stands in for the page. A tap on it ends the change and lands where it was meant to.
root.addEventListener('click', async e => {
  if (e.target !== root || !change) return;
  change.skipTransition();
  await change.finished;
  document.elementFromPoint(e.clientX, e.clientY)?.closest('a, button')?.click();
});
prefersDark.addEventListener('change', () => {
  mixDyes();
  wake();
});
function nameMotion() {
  root.classList.toggle('is-still', isCalm());
  $('[data-switch=motion]').setAttribute('aria-label', isCalm() ? 'Play motion' : 'Pause motion');
}
$('[data-switch=motion]').addEventListener('click', () => {
  const next = isCalm() ? 'playing' : 'paused';
  root.dataset.motion = next;
  store('ben-motion', next);
  nameMotion();
  frozen = isCalm(); // pausing stops everything at once, also what you set off yourself, until you touch it again
  last = performance.now();
  wake();
});
prefersCalm.addEventListener('change', () => {
  nameMotion();
  wake();
});
flight.onuse = () => {
  used(thrustify);
  frozen = false;
  wake(3000);
};

/* ---------- Heavier things, only when they are about to be needed ---------- */
async function fetchPicture(picture) {
  if (picture.asked) return;
  picture.asked = true;
  try {
    picture.source = await (picture.video ? openVideo : openImage)(picture.src);
    picture.texture = silk.picture(picture.source);
    picture.aspect =
      (picture.source.naturalWidth || picture.source.videoWidth) / (picture.source.naturalHeight || picture.source.videoHeight);
    wake(400);
  } catch {
    picture.asked = false;
  }
}
async function openImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}
function openVideo(src) {
  const video = Object.assign(document.createElement('video'), {
    muted: true,
    loop: true,
    playsInline: true,
    preload: 'auto',
    src,
  });
  return new Promise((ready, fail) => {
    video.addEventListener('loadeddata', () => ready(video), { once: true });
    video.addEventListener('error', fail, { once: true });
    video.play().catch(() => {});
  });
}
// Videos run only while their cloth is on screen.
function roll({ pictures, picture, live }, still) {
  pictures.forEach((p, n) => {
    if (!p.video || !p.texture) return;
    const { source } = p,
      on = live && !still && n === picture;
    if (on) {
      if (source.paused) source.play().catch(() => {});
      if (source.readyState > 1) silk.picture(source, p.texture);
    } else if (!source.paused) source.pause();
  });
}
// Some phrases in the copy are handles: they weave another picture into the cloth.
function hangHandles() {
  for (const scene of cloths) {
    const handles = $$('[data-picture]', document.getElementById(scene.id)).map(phrase => {
      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'dyed';
      handle.dataset.dye = phrase.dataset.dye || 'indigo';
      handle.textContent = phrase.textContent;
      phrase.replaceWith(handle);
      return [handle, +phrase.dataset.picture];
    });
    const mark = () => handles.forEach(([handle, n]) => handle.setAttribute('aria-pressed', String(n === scene.picture)));
    handles.forEach(([handle, n]) =>
      handle.addEventListener('click', () => {
        scene.show(n);
        fetchPicture(scene.pictures[n]);
        mark();
        wake(1600);
      }),
    );
    mark();
  }
}
const later = window.requestIdleCallback || (run => setTimeout(run, 600));
function furnishLater() {
  if (scenes.includes(thrustify))
    later(
      () =>
        flight.load(canvas.dataset.flight, canvas.dataset.pilot).then(
          () => wake(),
          () => {
            flyer.hidden = true;
            used(thrustify); // nothing left to throw
          },
        ),
      { timeout: 2000 }, // a device that is busy drawing every frame is never idle
    );
  else flyer.hidden = true;
  if (!navigator.connection?.saveData) setTimeout(() => cloths[0] && fetchPicture(cloths[0].pictures[0]), 3500);
}

// With nothing to draw on there is no stage, and the plain page says everything the stage does.
function strike() {
  silk = null;
  up = false;
  root.classList.remove('staged');
  $$('button.dyed').forEach(handle => {
    handle.disabled = true;
  });
}
// A busy phone may take the graphics away. Usually it gives them back; if not, stop waiting.
let patience = 0;
const wait = () => {
  patience = setTimeout(() => (document.hidden ? wait() : strike()), 4000);
};
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  cancelAnimationFrame(queued);
  queued = -1;
  wait();
});
canvas.addEventListener('webglcontextrestored', () => {
  clearTimeout(patience);
  build();
  queued = 0;
  if (up) wake();
  else measure();
});

// Paper gets the plain page.
addEventListener('beforeprint', () => {
  if (up) root.classList.remove('staged');
});
addEventListener('afterprint', () => {
  if (up) root.classList.add('staged');
});
function begin() {
  try {
    build();
  } catch (error) {
    console.warn(error);
    return strike();
  }
  hangHandles();
  measure();
  // A link to a section opens there. Reloading or coming back keeps the place the browser remembers.
  const fresh = (performance.getEntriesByType('navigation')[0]?.type ?? 'navigate') === 'navigate';
  const i = fresh ? sceneOf(document.getElementById(location.hash.slice(1))) : -1;
  if (i > 0 && up) go(i, { smoothly: false });
  lastTop = scrollY;
  at = round(settle(scrolled()));
  captions.forEach((c, n) => {
    c.at = n < at ? 2 : 0;
  });
  if (!at && !root.classList.contains('is-elsewhere')) captions[0].at = 1;
  const [opening] = captions;
  opening.el.addEventListener('animationend', () => opening.done && opening.el.classList.remove('is-arriving'), { once: true });
  new ResizeObserver(() => {
    view.W = 0;
    wake();
  }).observe(stage);
  document.fonts?.ready.then(() => {
    view.W = 0;
    if (up) wake();
    else measure();
  });
  placed = true;
  furnishLater();
  last = performance.now();
  wake();
}
mixDyes();
nameMotion();
if (root.classList.contains('staged')) {
  raise();
  // Starting the graphics is the most work the page ever does, so the browser shows the words first.
  up = false;
  requestAnimationFrame(() => requestAnimationFrame(begin));
}
