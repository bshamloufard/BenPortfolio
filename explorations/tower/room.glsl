#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
// The page is a wall. Every window in it is a room, 16 by 20 pixels, and somebody works in there.
// By day a room answers with its awning, at night with its lamp. How far the awning is down, or how
// bright the lamp is, is the only grey there is: from across the street the rooms are the dots of a picture.
uniform sampler2D uRooms;                    // level, who and where, mood, is there a window at all
uniform vec2 uOrigin; uniform float uK, uH, uNight, uT; uniform vec3 uPal[8];
out vec4 o;
const ivec2 CELL = ivec2(16, 20);
// people, 7 x 9 pixels, one row per 7 bits
const int WHO[36] = int[36](
  0x1c,0x1c,0x1c,0x08,0x3e,0x7f,0x5d,0x5d,0x1c,      // standing, facing the street
  0x1c,0x1c,0x1c,0x08,0x1c,0x3c,0x3f,0x38,0x38,      // at the desk
  0x5d,0x5d,0x5d,0x2a,0x3e,0x1c,0x1c,0x1c,0x1c,      // both arms up
  0x0e,0x0e,0x0e,0x04,0x1e,0x2f,0x2e,0x4e,0x0e);     // turning round
bool who(int pose, ivec2 c) { return c.x >= 0 && c.x < 7 && c.y >= 0 && c.y < 9 && ((WHO[pose * 9 + c.y] >> (6 - c.x)) & 1) == 1; }
float b8(ivec2 p) { p &= 7; int x = p.x, y = p.y, q = x ^ y; int v = ((q & 1) << 5) | ((y & 1) << 4) | ((q & 2) << 2) | ((y & 2) << 1) | ((q & 4) >> 1) | ((y & 4) >> 2); return (float(v) + .5) / 64.; }
uint hu(uint x) { x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
float id(ivec2 p, uint k) { return float(hu(uint(p.x + 64) + uint(p.y + 64) * 4096u + k * 7919u) >> 8u) / 16777216.; }

void main() {
  ivec2 p = ivec2(floor(vec2(gl_FragCoord.x, uH - gl_FragCoord.y) / uK)) - ivec2(uOrigin), g = p / CELL, q = p - g * CELL;
  vec4 r = texelFetch(uRooms, g, 0); float k = b8(p), h1 = id(g, 1u), h2 = id(g, 2u), h3 = id(g, 3u); int c = 0;
  if (r.a > .5 && p.x >= 0 && p.y >= 0) {
    ivec2 w = q - ivec2(3, 3); bool open = w.x >= 0 && w.x < 10 && w.y >= 0 && w.y < 13;     // the opening is 10 x 13
    int at = int(floor(r.g * 255. + .5)), pose = at >> 6, px = (at & 63) - 8; bool someone = h1 < .72;
    ivec2 s = w - ivec2(px, 4); bool body = someone && who(pose, s);
    bool desk = h2 < .5 && w.y >= 10 && w.x >= 6, plant = h2 > .8 && w.x >= 7 && w.y >= 8 && !(w.y == 8 && w.x == 7) && !(w.y > 10 && w.x == 7);
    if (uNight < .5) {
      int len = int(floor(r.r * 14. + .5)), a = q.y - 2; bool wide = q.x >= 2 && q.x <= 13;
      if (open) {
        c = 2;                                                                               // glass, black from outside
        float sky = (sin(float(p.x) * .021 + uT * .22) + sin(float(p.y) * .016 - uT * .13 + float(p.x) * .008) + .9) * .36 - float(w.y) * .03;
        if (sky > k) c = 5;                                                                  // a cloud goes by in the panes
        if (body) c = 6; if (plant) c = 7;
        if (w.x == 5 && !body) c = 1;
      }
      if (q.y == 16 && wide) c = 6; if (q.y == 17 && q.x >= 3 && q.x <= 14) c = 1;             // sill and its shadow
      if (!open && q.x == 13 && q.y >= 3 && q.y <= 15) c = 1;
      if (wide && a >= 0 && a <= max(len, 1)) { bool hem = a == max(len, 1); c = hem ? (len > 1 && ((q.x >> 1) & 1) == 0 ? 3 : 4) : ((q.x >> 1) % 3 == 0 ? 4 : 3); }
      else if (len > 1 && q.x >= 4 && q.x <= 15 && a >= 2 && a <= len + 2 && !open) c = 1;   // the awning throws a hard shadow
    } else {
      float L = r.r; bool tv = r.b > .5;
      if (open) {
        c = 1;
        if (L > .04) {
          vec2 lamp = vec2(h3 < .5 ? 2.5 : 7.5, h2 < .4 ? 1.5 : 5.); float d = length((vec2(w) + .5 - lamp) * vec2(1., .85));
          float e = L * 2.25 - d * .115 + (tv ? .25 * sin(uT * 9. + h1 * 40.) * sin(uT * 23. + h2 * 9.) : 0.);
          int lv = int(clamp(floor(e + 1. - k), 0., 3.)); c = lv == 0 ? 1 : lv == 1 ? (tv ? 6 : 5) : lv == 2 ? (tv ? 6 : 3) : 4;
          if (d < 1.2 && L > .3) c = 4;
          if (body || desk || plant) c = 0; if (w.x == 5 && !body) c = lv > 1 ? 5 : 0;
        } else if (w.x == 5) c = 0;
      }
      if (q.y == 16 && q.x >= 2 && q.x <= 13) c = L > .5 ? 5 : 2;
    }
  }
  o = vec4(uPal[c], 1.);
}
