#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
// The page is a glass tower, and every pane is a room with somebody at work in it.
// By day the glass is a mirror: it shows the sky, each pane a little out of true, and only an open window lets you
// see inside. At night it is a lantern: the sky goes, and the rooms that are lit show who is still there.
// How far a window is open, or how bright its lamp is, is the only grey there is, so the rooms are the dots of a picture.
// One texel of this canvas is one pixel of the drawing. Nothing is ever blended.
uniform sampler2D uRooms;                                   // level, pose and place, television
uniform int uCam, uN; uniform ivec2 uCell; uniform float uH, uNight, uT, uHush, uClear, uPuff; uniform vec3 uPal[10], uSun; uniform vec4 uBox[6];
out vec4 o;
// people, 7 x 9 pixels, one row per 7 bits
const int WHO[45] = int[45](
  0x1c,0x1c,0x1c,0x08,0x3e,0x7f,0x5d,0x5d,0x1c,             // standing, facing the street
  0x1c,0x1c,0x1c,0x08,0x1c,0x3c,0x3f,0x38,0x38,             // typing
  0x5d,0x5d,0x5d,0x2a,0x3e,0x1c,0x1c,0x1c,0x1c,             // both arms up
  0x0e,0x0e,0x0e,0x04,0x1e,0x2f,0x2e,0x4e,0x0e,             // walking about
  0x1c,0x1c,0x1c,0x08,0x1c,0x3f,0x3c,0x38,0x38);            // typing, the other hand
bool who(int pose, ivec2 c) { return c.x >= 0 && c.x < 7 && c.y >= 0 && c.y < 9 && ((WHO[pose * 9 + c.y] >> (6 - c.x)) & 1) == 1; }
float b8(ivec2 p) { p &= 7; int x = p.x, y = p.y, q = x ^ y; int v = ((q & 1) << 5) | ((y & 1) << 4) | ((q & 2) << 2) | ((y & 2) << 1) | ((q & 4) >> 1) | ((y & 4) >> 2); return (float(v) + .5) / 64.; }
uint hu(uint x) { x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
float id(ivec2 p, uint k) { return float(hu(uint(p.x + 32768) + uint(p.y + 32768) * 65537u + k * 7919u) >> 8u) / 16777216.; }
float vn(vec2 p) { ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); f = f * f * (3. - 2. * f); return mix(mix(id(i, 9u), id(i + ivec2(1, 0), 9u), f.x), mix(id(i + ivec2(0, 1), 9u), id(i + 1, 9u), f.x), f.y); }
// heaped clouds: a slow shape, and cauliflower on top of it
float heap(vec2 p) { float s = vn(p) * .62 + vn(p * 2.1 + 7.) * .26, a = .17; p = p * 4.3 + 3.; for (int i = 0; i < 4; i++) { s += a * (1. - abs(2. * vn(p) - 1.)) - a * .5; p = mat2(1.62, 1.1, -1.1, 1.62) * p + 5.; a *= .56; } return s; }

void main() {
  ivec2 s = ivec2(gl_FragCoord.x, uH - gl_FragCoord.y), p = s + ivec2(uCam, 0), g = ivec2(int(floor(float(p.x) / float(uCell.x))), s.y / uCell.y), q = p - g * uCell;
  vec4 r = texelFetch(uRooms, ivec2(((g.x % uN) + uN) % uN, g.y), 0); float k = b8(s), h1 = id(g, 1u), h2 = id(g, 2u), h3 = id(g, 3u);
  vec2 f = vec2(s); float d = 1e4; for (int i = 0; i < 6; i++) d = min(d, length(max(abs(f - uBox[i].xy) - uBox[i].zw, 0.)));
  ivec2 w = q - 1, P = uCell - ivec2(1, 2); bool pane = w.x >= 0 && w.x < P.x && w.y >= 0 && w.y < P.y;
  int at = int(floor(r.g * 255. + .5)), pose = at >> 5, px = (at & 31) - 12; bool body = h1 < .84 && who(pose, w - ivec2(px, P.y - 9)), head = body && w.y < P.y - 6;
  bool desk = h2 < .5 && w.y >= P.y - 3 && w.x >= P.x - 5, plant = h2 > .86 && w.x >= P.x - 4 && w.y >= P.y - 5 && !(w.x == P.x - 4 && (w.y == P.y - 5 || w.y > P.y - 3));
  int c = 0;
  if (uNight < .5) {
    // the mirror: a sky that stands still while the building goes by, and no two panes hang quite straight
    vec2 tilt = (vec2(h2, h3) - .5) * vec2(13., 9.), e = pane ? f + tilt + (vec2(w) - 5.) * (vec2(h3, h1) - .5) * .5 : f, u = e / (vec2(168., 118.) * uPuff) + vec2(uT * .03, 0.);
    float n = heap(u), lit = clamp((n - heap(u + vec2(.10, -.16))) * 3.4 + .62, 0., 1.), edge = 6. + uHush * max(smoothstep(.34, .6, n), vn(f / vec2(44., 26.) + 11.) * .9), near = 1. - smoothstep(edge, edge + 9., d);
    float cloud = max(smoothstep(.475, .60, n - uClear), near); lit = max(lit, near);
    bool quiet = near > .5;
    c = cloud > k ? (lit > b8(s + 4) ? 0 : 1) : (f.y / uH * .9 + .28 > b8(s + ivec2(2, 5)) ? 2 : 3);
    if (length(e - uSun.xy) < uSun.z && cloud < .9) c = 6;                                // the sun, in as many pieces as there are panes
    if (!pane) c = 0;
    else if (c == 0 && !quiet && (w.y == P.y - 1 || w.x == P.x - 1)) c = 8;                      // the edge of a pane, where there is only cloud to see
    int open = int(floor(r.r * float(P.y) + .5));
    if (pane && open > 0 && w.y < open) {
      c = 4; float shirt = h3;
      if (desk || plant) c = 7;
      if (body) c = head ? 0 : shirt < .2 ? 5 : shirt < .32 ? 6 : shirt < .48 ? 0 : 2;
      if (open < P.y && w.y == open - 1) c = 0;                                             // the top of the pane, on its way down
    }
  } else if (pane) {
    vec2 e = f + (vec2(h2, h3) - .5) * vec2(13., 9.); float n = heap(e / (vec2(168., 118.) * uPuff) + vec2(uT * .03, 0.)), far = smoothstep(0., uHush, d - 6. + (n - .5) * uHush * .6), L = r.r, m = length(e - uSun.xy); bool tv = r.b > .5;
    c = far > k ? (smoothstep(.42, .72, n) * .8 > b8(s + 3) ? 2 : 1) : 0;
    if (m < uSun.z * .8 && far > .2) c = smoothstep(.45, .62, vn(e / 9. + 3.)) * .75 > b8(s + 5) ? 2 : 8;                  // the moon hangs where the sun did
    if (L > .04) {
      vec2 lamp = vec2(h3 < .5 ? 2. : float(P.x) - 4., h2 < .4 ? 1.5 : float(P.y) * .32); float dl = length((vec2(w) + .5 - lamp) * vec2(1., .8));
      float v = L * 2.35 - dl * .115 + (tv ? .25 * sin(uT * 9. + h1 * 40.) * sin(uT * 23. + h2 * 9.) : 0.);
      int lv = int(clamp(floor(v + 1. - k), 0., 3.)); c = lv == 0 ? 1 : lv == 1 ? (tv ? 6 : 5) : lv == 2 ? (tv ? 6 : 3) : 4;
      if (dl < 1.2 && L > .3) c = 4;
      if (body || desk || plant) c = 7;
    }
  }
  o = vec4(uPal[c], 1.);
}
