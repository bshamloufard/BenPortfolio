#version 300 es
precision highp float;
uniform sampler2D uS, uH, uNoise; uniform vec2 uRes, uFrom, uView, uStrip; uniform vec3 uSun; uniform float uQ, uDusk, uWide, uLamp, uMoon, uBare;
uniform vec3 uDay[4], uNight[6]; out vec4 o;
float bn(ivec2 p){ return (texelFetch(uNoise, p & 127, 0).r * 255. + .5) / 256.; }
void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y); ivec2 c = ivec2(p + uFrom); vec2 uv = p / uRes;
  float t = bn(c), r = length(p - uSun.xy), dark = 0., far = 0., lamp = 0.;
  if (uBare < .5) {
    float a = bn(c + ivec2(37, 71)) * 6.2832, b = bn(c + ivec2(89, 17)); far = texelFetch(uS, ivec2(p), 0).a * 255.;
    vec2 j = uv + vec2(cos(a), sin(a)) * sqrt(b) * (.35 + far * uWide / (r + 200. * uQ)) / uRes; j.y = clamp(j.y, (uStrip.x + 1.) / uRes.y, (uStrip.y - 1.) / uRes.y); vec4 s = textureLod(uS, j, 0.), h = texelFetch(uH, ivec2(p), 0); far = max(far, s.a * 255.) / uQ;
    vec3 v = smoothstep(0., .023, s.rgb - max(h.g, textureLod(uH, j, 0.).g) - .0125); dark = (v.r + v.g + v.b) / 3.;
    if (uLamp > 0.) { // what has a lamp behind it. Light lies on the wall around things, not on top of them
      vec4 m = textureLod(uH, uv, 2.); lamp = m.a * .34 + textureLod(uH, uv, 3.6).a * .42 + textureLod(uH, uv, 5.2).a * .5; lamp *= uLamp * (1. - .3 * dark);
      if (textureLod(uH, uv, 3.).g > .004) lamp = min(.62, lamp * 2.6) * smoothstep(-.01, .05, textureLod(uH, uv, 3.4).g - h.g);
    }
  }
  // day: dots are shadow, blue as shadows are on a white wall, and thinner the further they fall
  float d = dark * mix(.74, .13, smoothstep(0., 100., far));
  vec3 day = t < d ? uDay[t < d * d * .75 ? 3 : t < d * .55 ? 2 : 1] : uDay[0]; if (uDusk <= 0.) { o = vec4(day, 1.); return; }
  // night: dots are light. The moon is a cold one in the corner, and the name has lamps behind it
  float moon = (.055 + .28 * uMoon / (1. + pow(r / uQ / 210., 2.))) * (1. - dark) * smoothstep(.45, .9, uDusk);
  float n = moon + lamp; vec3 night = t < n ? (t < lamp ? uNight[t < lamp * lamp * .7 ? 5 : t < lamp * .5 ? 4 : 3] : uNight[t < moon * .3 ? 2 : 1]) : uNight[0];
  // it comes down from the top of the window, and it is already there in every shadow
  float y = (p.y - uView.x) / uView.y, fall = smoothstep(-.02, 1.02, (uDusk * 1.75 - y * .95) / .62 - .08 + dark * .55 * smoothstep(0., .25, uDusk));
  o = vec4(bn(c + ivec2(53, 101)) < fall ? night : day, 1.);
}
