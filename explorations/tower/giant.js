// One giant, drawn by whoever is at work. Lengths are in giants: the ground is 0, the top of the head is -1, forward is +x.
// Walking is played from joint angles the way gait labs plot them; standing, bending and reaching are solved from where
// the feet and the hand have to be. The two are mixed by how fast it goes.
const R = Math.PI / 180, mix = (a, b, u) => a + (b - a) * u, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const bell = (x, m, s) => { let d = x - m; d -= Math.round(d); return Math.exp(-d * d / (2 * s * s)); };
const THIGH = .238, SHIN = .238, UPPER = .17, FORE = .175, TORSO = .315;
export const ARM = UPPER + FORE;

function two(a, t, l1, l2, bend) {
  const dx = t[0] - a[0], dy = t[1] - a[1], d = Math.hypot(dx, dy) || 1e-4, m = Math.min(d, (l1 + l2) * .999), w = Math.atan2(dy, dx), c = Math.acos(clamp((l1 * l1 + m * m - l2 * l2) / (2 * l1 * m), -1, 1));
  return [[a[0] + Math.cos(w + bend * c) * l1, a[1] + Math.sin(w + bend * c) * l1], [a[0] + dx / d * m, a[1] + dy / d * m]];
}
const add = (o, x, y) => [o[0] + x, o[1] + y], lerp = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u)];

function walking(p, run, duck) {
  const leg = (p) => {
    const h = (mix(5, 13, run) + 28 * duck + mix(25, 42, run) * (1 - .25 * duck) * Math.cos(2 * Math.PI * p)) * R, k = (3 + 52 * duck + 14 * bell(p, .14, .06) + mix(56, 100, run) * bell(p, mix(.72, .68, run), .1)) * R, f = (14 * bell(p, 0, .05) - 55 * bell(p, .6, .085)) * R;
    const K = [Math.sin(h) * THIGH, Math.cos(h) * THIGH], A = [K[0] + Math.sin(h - k) * SHIN, K[1] + Math.cos(h - k) * SHIN]; return [K, [A[0] - .02, A[1]], [A[0] + Math.cos(f) * .085, A[1] - Math.sin(f) * .085 + .004]];
  };
  const arm = (p) => { const s = (2 + mix(32, 50, run) * Math.cos(2 * Math.PI * p)) * R, e = (mix(26, 84, run) + mix(20, 22, run) * Math.cos(2 * Math.PI * (p - .05))) * R, E = [Math.sin(s) * UPPER, Math.cos(s) * UPPER]; return [E, [E[0] + Math.sin(s + e) * FORE, E[1] + Math.cos(s + e) * FORE]]; };
  const a = leg(p), b = leg(p + .5), low = Math.max(a[1][1], a[2][1], b[1][1], b[2][1]) + .028, lean = (mix(4, 13, run) + 56 * duck) * R, P = [-.07 * duck, -low - run * .04 * Math.abs(Math.sin(2 * Math.PI * p))];
  const S = add(P, Math.sin(lean) * TORSO, -Math.cos(lean) * TORSO), j = (o, l) => l.map((v) => add(o, v[0], v[1])), twist = .052 + .022 * Math.cos(2 * Math.PI * p);
  return { P, S, lean, twist, a: j(P, a), b: j(P, b), m: j(add(S, -twist, .006), arm(p + .5)), n: j(add(S, twist, 0), arm(p)) };
}
function standing(t, bend, duck) {
  const P = [-.1 * bend - .08 * duck * (1 - bend), -.472 + .1 * bend + .06 * duck * (1 - bend)], lean = (1.5 + 86 * bend + 56 * duck * (1 - bend)) * R, S = add(P, Math.sin(lean) * TORSO, -Math.cos(lean) * TORSO), foot = (x) => { const [K, A] = two(P, [x, -.03], THIGH, SHIN, -1); return [K, [A[0] - .02, A[1]], [A[0] + .085, A[1] + .003]]; };
  const twist = .066, arm = (o, w) => two(add(S, o, .004), add(S, w, .33), UPPER, FORE, 1);
  return { P, S, lean, twist, a: foot(.075), b: foot(-.085), m: arm(twist, .12 + .01 * Math.sin(t * 1.3)), n: arm(-twist, -.13) };
}
// where the shoulder is once it stands there
export const shoulder = (bend, duck) => { const { S, twist } = standing(0, bend, duck); return [S[0] + twist, S[1]]; };
// reach: where the hand should be, and how much it wants to be there
export function giant({ p, run, rest, t, bend, duck = 0, reach, want }) {
  const w = walking(p, run, duck), s = standing(t, bend, duck), j = (k) => w[k].map((v, i) => lerp(v, s[k][i], rest)), P = lerp(w.P, s.P, rest), S = lerp(w.S, s.S, rest), lean = mix(w.lean, s.lean, rest);
  const a = j('a'), b = j('b'), n = j('n'), twist = mix(w.twist, s.twist, rest), side = mix(-w.twist, s.twist, Math.max(rest, want)), N = add(S, side, .005); let m = j('m');
  if (want > 0) { const r = two(N, reach, UPPER, FORE, 1); m = m.map((v, i) => lerp(v, r[i], want)); }
  // shoulders, ribs, waist, neck and a head that sits free above them, as on a sign
  const ux = Math.sin(lean), uy = -Math.cos(lean), W = add(P, ux * .105, uy * .105), B = add(S, -ux * .05, -uy * .05), nod = lean - .2 * duck - .5 * bend * rest, C = add(S, Math.sin(nod) * .135 + .01 + .014 * want, -Math.cos(nod) * .135), leg = (l) => [[P, l[0], .058, .042], [l[0], l[1], .04, .027], [l[1], l[2], .026, .021]], arm = (o, l) => [[o, l[0], .034, .029], [l[0], l[1], .028, .024]];
  const core = [...leg(a), [P, W, .06, .05], [W, B, .05, .074], [add(S, -twist, .006), add(S, twist, 0), .036, .036], [S, C, .02, .02], [C, add(C, .004, -.006), .054, .053]];
  return { far: [...leg(b), ...arm(add(S, twist, 0), n)], core, arm: arm(N, m), hand: m[1], S: N };
}
export function dist(list, x, y, fat) {
  let d = 9;
  for (const [a, b, r, s] of list) { const ux = b[0] - a[0], uy = b[1] - a[1], t = clamp(((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy + 1e-6)); d = Math.min(d, Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t) - (r + (s - r) * t) * fat); }
  return d;
}
