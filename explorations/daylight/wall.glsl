#version 300 es
precision highp float;
uniform sampler2D uS, uH, uNoise; uniform vec2 uRes, uFrom, uView, uStrip; uniform vec3 uSun; uniform float uQ, uDusk, uWide, uLamp, uMoon, uBare; uniform vec4 uName;
uniform vec3 uDay[4], uNight[6]; out vec4 o;
const ivec2 SIDES[4] = ivec2[4](ivec2(-1, 0), ivec2(1, 0), ivec2(0, -1), ivec2(0, 1));
float bn(ivec2 p){ return (texelFetch(uNoise, p & 127, 0).r * 255. + .5) / 256.; }
float name(vec2 p){ vec4 h = textureLod(uH, p / uRes, 0.); return h.g > .003 ? 0. : h.a; }
void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y); ivec2 c = ivec2(p + uFrom); vec2 uv = p / uRes;
  float t = bn(c), r = length(p - uSun.xy), dark = 0., far = 0., lamp = 0., line = 0.;
  if (uBare < .5) {
    float a = bn(c + ivec2(37, 71)) * 6.2832, b = bn(c + ivec2(89, 17)); far = texelFetch(uS, ivec2(p), 0).a * 255.;
    vec2 j = uv + vec2(cos(a), sin(a)) * sqrt(b) * (.35 + far * uWide / (r + 200. * uQ)) / uRes; j.y = clamp(j.y, (uStrip.x + 1.) / uRes.y, (uStrip.y - 1.) / uRes.y); vec4 s = textureLod(uS, j, 0.), h = texelFetch(uH, ivec2(p), 0); far = max(far, s.a * 255.) / uQ;
    vec3 v = smoothstep(0., .023, s.rgb - max(h.g, textureLod(uH, j, 0.).g) - .0125); dark = (v.r + v.g + v.b) / 3.;
    if (h.g > 0. && h.b == 0.) { float n = 1.; for (int i = 0; i < 4; i++) n = min(n, texelFetch(uH, ivec2(p) + SIDES[i], 0).g); line = step(.016, h.g - n); } // the edge of everything that stands out of it, as thin as a pencil
    if (uLamp > 0.) { // what has a lamp behind it. Light lies on the wall around things, not on top of them
      vec2 w = (vec2(bn(c + ivec2(23, 47)), bn(c + ivec2(61, 11))) + vec2(bn(c + ivec2(79, 101)), bn(c + ivec2(7, 88))) - 1.) / uRes; // every dot looks at its own spot, so the steps of the blur do not show
      lamp = textureLod(uH, uv + w * 4., 2.).a * .38 + textureLod(uH, uv + w * 12., 3.6).a * .46 + textureLod(uH, uv + w * 37., 5.2).a * .32; lamp = max(0., lamp - .035) * uLamp * (1. - .3 * dark);
      if (textureLod(uH, uv, 3.).g > .004) lamp = min(.62, lamp * 2.6) * smoothstep(-.01, .05, textureLod(uH, uv, 3.4).g - h.g);
    }
  }
  // the name hangs in front of the wall: its shadow is the whole name again, drawn away from the light and grown a little
  vec2 q = mix(p, uSun.xy, uName.x); float sign = 0., run = length(q - p) / uQ;
  if (uBare < .5 && uName.x > 0.) for (int i = 0; i < 3; i++) { float a = bn(c + ivec2(17 + i * 41, 59 + i * 23)) * 6.2832, b = bn(c + ivec2(97 + i * 11, 5 + i * 67)); sign += name(q + vec2(cos(a), sin(a)) * sqrt(b) * uName.y) / 3.; }
  // day: dots are shadow, blue as shadows are on a white wall, and thinner the further they fall
  float d = max(dark * mix(.74, .13, smoothstep(0., 100., far)), sign * mix(uName.z, .26, smoothstep(0., 170., run))); dark = max(dark, sign);
  vec3 day = t < d ? uDay[t < d * d * .75 ? 3 : t < d * .55 ? 2 : 1] : line > 0. ? uDay[2] : uDay[0]; if (uDusk <= 0.) { o = vec4(day, 1.); return; }
  // night: dots are light. The moon is a cold one in the corner, and the name has lamps behind it
  float moon = (.055 + .28 * uMoon / (1. + pow(r / uQ / 210., 2.))) * (1. - dark) * smoothstep(.45, .9, uDusk);
  float n = moon + lamp; vec3 night = t < n ? (t < lamp ? uNight[t < lamp * lamp * .7 ? 5 : t < lamp * .5 ? 4 : 3] : uNight[t < moon * .3 ? 2 : 1]) : uNight[0];
  // it comes down from the top of the window, and it is already there in every shadow
  float y = (p.y - uView.x) / uView.y, fall = smoothstep(-.02, 1.02, (uDusk * 1.75 - y * .95) / .62 - .08 + dark * .55 * smoothstep(0., .25, uDusk));
  o = vec4(bn(c + ivec2(53, 101)) < fall ? night : day, 1.);
}
