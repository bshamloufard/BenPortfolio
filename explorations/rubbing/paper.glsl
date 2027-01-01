#version 300 es
precision highp float;
in vec2 vP;                       // css px from the middle of the cover
uniform sampler2D uIron, uLaid, uTooth;
uniform float uSize, uR, uRing[6], uNight; uniform vec2 uTurn[6];
uniform vec2 uFrom, uLight; uniform vec3 uTone[3];
out vec4 o;
void main(){
  vec2 uv = vP / uSize + .5, lay = texture(uLaid, uv).rg;
  float laid = lay.r;                                      // how much the strokes have left here, and (lay.g) which way they went
  if (laid < .006) discard;
  vec2 f = texture(uIron, uv).rg; float touch = f.r;       // how hard the iron pushes back: first the part that stands still
  if (f.g < .5) {                                          // and under it the rings that turn
    float r = length(vP); vec2 q = uTurn[0];
    for (int i = 0; i < 5; i++) if (r > uRing[i] * uR) q = uTurn[i + 1];
    touch = texture(uIron, vec2(q.x * vP.x + q.y * vP.y, -q.y * vP.x + q.x * vP.y) / uSize + .5).b;
  }
  float d = laid * touch * 1.15;
  // the tooth of the paper, every height equally common, dragged out a little along the stroke
  vec2 grain = gl_FragCoord.xy + uFrom; float w = -(lay.g - .5) * 3.14159; vec2 along = vec2(cos(w), sin(w));
  float t = .5 * (texture(uTooth, grain / 512.).r + texture(uTooth, vec2(dot(grain, along) / 7., dot(grain, vec2(-along.y, along.x))) / 512. + .37).r);
  t = t < .5 ? 2. * t * t : 1. - 2. * (1. - t) * (1. - t);
  if (t > d) discard;
  float x = t / d, k = d;
  if (uNight > .5) {                                       // wax shines across the way it was rubbed, near the light
    vec2 l = (uLight - vP) / 300.; l.y = -l.y; float near = exp(-dot(l, l)), a = dot(normalize(l + 1e-4), along);
    k = .5 * d * d + near * (.2 + .9 * pow(1. - a * a, 3.)) * touch;
  }
  o = vec4(x < k * .95 ? uTone[2] : x < .34 + k * .62 ? uTone[1] : uTone[0], 1.);
}
