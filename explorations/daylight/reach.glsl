#version 300 es
precision highp float;
// Walk towards the light in steps of 1, 2, 4, 8 ... Every step doubles how far a dot has looked, and a shadow is whatever is
// still higher than the ray when it gets there. Three points of the sun at once (r, g, b), so that edges soften with distance (a).
uniform sampler2D uS; uniform vec2 uRes, uStrip; uniform vec3 uSun; uniform float uStep, uWide, uLow; out vec4 o;
const vec2 K[3] = vec2[3](vec2(0., 1.), vec2(.866, -.5), vec2(-.866, -.5));
void main(){
  vec2 p = gl_FragCoord.xy; vec4 s = texelFetch(uS, ivec2(p), 0); float best = max(s.r, max(s.g, s.b));
  for (int i = 0; i < 3; i++) {
    vec2 l = uSun.xy + K[i] * uWide - p; float r = max(length(l), 1.), e = max(uSun.z / r, uLow); vec2 q = p + l / r * uStep; if (uStep > r || q.y < uStrip.x || q.y > uStrip.y) continue;
    vec4 t = textureLod(uS, q / uRes, 0.); float v = t[i] - uStep * e / 50.;
    if (v > s[i]) s[i] = v;
    if (v > best) { best = v; s.a = t.a + uStep / 255.; }
  }
  o = s;
}
