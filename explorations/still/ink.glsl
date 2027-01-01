#version 300 es
precision highp float;
// What is drawn. Where the water is still the glass is clear and you read the page itself. Type that is only carried along
// stays type. Ink that is stretched comes apart into pixels: black by day is two inks, white by night is two lights, and the
// two do not travel at quite the same speed.
uniform sampler2D uMap, uSheet, uNoise, uRow, uColour;
uniform vec2 uRes, uSize, uPage, uShot; uniform float uTop, uQ, uCell, uFine, uNight, uShow, uFull; uniform vec4 uDrop, uBlock, uPhoto, uShore, uBeach; uniform vec3 uTwist, uWalls;
uniform vec3 uPaper[2], uInk[2], uSoft[2], uA[2], uB[2], uLow[2], uHigh[2], uDeep[2]; out vec4 o;
float bn(ivec2 p){ return (texelFetch(uNoise, p & 127, 0).r * 255. + .5) / 256.; }
// at night the water is deep, and a little light comes down from the surface. The page behind is painted with the very same dots
vec3 water(ivec2 g, int L){ float d = .5 * exp(-float(g.y) * uCell / uQ / 300.), t = bn(g + ivec2(61, 29)); return L == 1 && t < d ? uDeep[t < d * d * .8 ? 1 : 0] : uPaper[L]; }
vec2 ink(vec2 p, vec2 gx, vec2 gy){ return p.x < 0. || p.x > uPage.x ? vec2(0.) : textureGrad(uSheet, (p + vec2(0., uTop)) / uPage, gx / uPage, gy / uPage).rg; }
vec4 from(vec2 p){ // where the ink at p came from, less p. A drop of clear water pushes everything aside and takes nothing away
  vec2 r = p - uDrop.xy, e = vec2(0.), sh = clamp((p - uShore.xy) / uBeach.xy, 0., 1.) * clamp((uShore.zw - p) / uBeach.zw, 0., 1.); float l = length(r), R = uDrop.z;
  if (R > 0.) { if (l > R) e = r * (sqrt(1. - R * R / (l * l)) - 1.) * sh.x * sh.y; else if (uDrop.w > .5) return vec4(-r / max(l, 1.) * 40. * exp((l - R) / 54.), 0., 1.); else e = -r; }
  // the top and the bottom of the window are the walls of the vessel: while the page is moving, the ink drags along them
  if (uWalls.z != 0.) { float a = max(0., p.y - uWalls.x), b = max(0., uWalls.y - p.y); e.x += uWalls.z * (exp(-a / 34.) * (1. + .3 * sin(a * .11)) - exp(-b / 34.) * (1. + .3 * sin(b * .11))); }
  vec4 m = texture(uMap, (p + e) / uSize); return vec4(m.xy + e, m.z, 0.);
}
void main(){
  vec2 c = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y), off = vec2(0., floor(uTop * uQ + .5)), p = c / uQ, pg = p + vec2(0., uTop); float by = (p.y - uBlock.y) / max(uBlock.w, .01) * uTwist.y, C = (uBlock.w > 0. && by > uShot.x && by < uShot.y && p.y > uBlock.y && p.y < uBlock.y + uBlock.w) || (pg.x > uPhoto.x && pg.x < uPhoto.z && pg.y > uPhoto.y && pg.y < uPhoto.w) ? uFine : uCell;
  ivec2 g = ivec2(floor((c + off) / C)); vec2 q = ((vec2(g) + .5) * C - off) / uQ;
  float t = bn(g), t2 = bn(g + ivec2(37, 71)), t3 = bn(g + ivec2(89, 17)), cell = C / uQ; int L = int(uNight);
  bool at = uDrop.z == 0. && uWalls.z == 0. && uFull < .5 && !(uBlock.w > 0. && p.y > uBlock.y && p.y < uBlock.y + uBlock.w); // most of the water is still, and has nothing to say
  if (at) { vec4 m = texture(uMap, q / uSize); if (dot(m.xy, m.xy) < .05 && m.z < .004) { o = vec4(0.); return; } }
  vec2 r = q - uDrop.xy; float l = length(r), R = uDrop.z, rim = (t2 - .5) * min(14., R * .22); bool turn = uDrop.w > .5, under = R > 0. && l < R + (turn ? rim : rim * .4) && (turn || (q.x > uShore.x && q.x < uShore.z && q.y > uShore.y && q.y < uShore.w));
  if (under && !turn) { vec2 f = (q + vec2(0., uTop) - uPhoto.xy) / (uPhoto.zw - uPhoto.xy); // through a drop of clear water you see the picture as it was taken
    o = R < 2.5 ? vec4(0.) : vec4(uPhoto.z > 0. && f.x > 0. && f.y > 0. && f.x < 1. && f.y < 1. ? textureLod(uColour, f, 0.).rgb : water(g, L), 1.); return; }
  vec2 ab = vec2(0.), one; float soft = 0., wake = 0.; bool px;
  if (uBlock.w > 0. && p.y > uBlock.y && p.y < uBlock.y + uBlock.w && !under) { // the details of a job, unwinding out of the line they were stirred into
    vec2 s = p, w = vec2(uTwist.x, uTwist.x * .55); float v = (q.y - uBlock.y) / uBlock.w, dk = (w.x * cos(v * 6.2832) * 6.2832 + w.y * cos(v * 3.1416) * 3.1416) * uBlock.z / uBlock.w, sq = uTwist.y / uBlock.w, k = w.x * sin(v * 6.2832) + w.y * sin(v * 3.1416);
    float far = max(abs(k) * uBlock.z, v * (uTwist.y - uBlock.w)); bool shot = v * uTwist.y > uShot.x && v * uTwist.y < uShot.y; px = shot || abs(dk) + sq - 1. > .2 + .5 * t2; if (far < (shot ? 1. + 7. * t2 : .3)) { o = vec4(0.); return; } if (px) s = q;
    v = (s.y - uBlock.y) / uBlock.w; k = w.x * sin(v * 6.2832) + w.y * sin(v * 3.1416); float x = (s.x - uBlock.x) / uBlock.z + k, lost = x < 0. || x > 1. ? 1. : 0., aside = max(uBlock.x - s.x, s.x - uBlock.x - uBlock.z), f = px ? cell : 1. / uQ, j = min(abs(k) * .06, .014); vec2 dx = vec2(f / uBlock.z, 0.), dy = vec2(dk / uBlock.z, 1. / uBlock.w) * f;
    if (aside > 0. && (v * uTwist.y < uShot.y + 2. || lost > .5 || t2 < aside / 120.)) { o = vec4(0.); return; } // a line may run out past the edge of its column, a picture may not
    if (px) ab = vec2(textureGrad(uRow, vec2(x - j, v), dx, dy).r, textureGrad(uRow, vec2(x + j, v), dx, dy).r); else { one = textureGrad(uRow, vec2(x, v), dx, dy).rg; ab = one.rr; soft = one.g / max(one.r, .01); }
    if (!shot && lost > .5 && t3 > smoothstep(.05, .3, abs(k))) ab = vec2(0.); // wound right round the column a line comes back in at the other side; nearly unwound it no longer does
  } else {
    vec4 d = from(q); vec2 jx = (from(q + vec2(2., 0.)).xy - d.xy) / 2., jy = (from(q + vec2(0., 2.)).xy - d.xy) / 2.; float pull = length(jx) + length(jy), far = length(d.xy); vec2 at = q + d.xy + vec2(0., uTop); bool shot = at.x > uPhoto.x && at.x < uPhoto.z && at.y > uPhoto.y && at.y < uPhoto.w;
    wake = d.z; px = shot || pull > .14 + .42 * t2; vec2 gx = vec2(1., 0.) + jx, gy = vec2(0., 1.) + jy; if (shot && far < 1. + 4. * t2) { o = vec4(0.); return; } if (!under && uFull < .5 && far < .25 && t3 >= wake * .34) { o = vec4(0.); return; }
    if (px) { float s = min(length(texture(uMap, q / uSize).xy) * .05, 4.5) + (turn ? min(pull * 3., 3.) : 0.); vec2 n = far > .01 ? d.xy / far * s : vec2(0.); ab = vec2(ink(q + d.xy - n, gx * cell, gy * cell).r, ink(q + d.xy + n, gx * cell, gy * cell).r); if (under) { L = 1 - L; if (shot) ab = 1. - ab; } }
    else { one = ink(p + from(p).xy, gx / uQ, gy / uQ); ab = one.rr; soft = one.g / max(one.r, .01); if (under) L = 1 - L; }
  }
  if (t3 > uShow) { o = vec4(0.); return; }
  vec3 col = water(g, L); if (L == 1 ? t3 < wake * .5 : t3 < wake * .32) col = t3 < wake * wake * (L == 1 ? .26 : .08) ? uHigh[L] : uLow[L];
  if (px) { bool A = ab.x > t, B = ab.y > t; if (A && B) col = uInk[L]; else if (A) col = uA[L]; else if (B) col = uB[L]; }
  else col = mix(col, mix(uInk[L], uSoft[L], clamp(soft, 0., 1.)), ab.x);
  o = vec4(col, 1.);
}
