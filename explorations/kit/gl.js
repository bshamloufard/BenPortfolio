// A very small WebGL2 toolbox shared by the three explorations.
// Nothing here draws anything: it compiles, allocates, measures type and keeps time.

export function getGL(canvas, more = {}) {
  return canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
    ...more,
  });
}

const VERT = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;

export function program(gl, frag, vert = VERT, label = '') {
  const make = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src.trim());
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      throw new Error(label + ' ' + log + '\n' + src.trim().split('\n').map((l, i) => i + 1 + ': ' + l).join('\n'));
    }
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, vert));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(label + ' ' + gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

// A texture with a framebuffer around it.
export function target(gl, w, h, { internal, format, type, filter = gl.NEAREST, wrap = gl.CLAMP_TO_EDGE, data = null }) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  return { tex, fbo, w, h, ok, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); } };
}

export function pair(gl, w, h, opt) {
  let a = target(gl, w, h, opt), b = target(gl, w, h, opt);
  return {
    get read() { return a; },
    get write() { return b; },
    swap() { [a, b] = [b, a]; },
    get ok() { return a.ok && b.ok; },
    free() { a.free(); b.free(); },
  };
}

export function bind(gl, unit, tex, loc) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform1i(loc, unit);
}

export function draw(gl, fbo, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// Paint real DOM text into a 2D canvas, glyph by glyph, exactly where the browser put it.
// Kerning and tracking come out right because every character is measured, not guessed.
export function paintText(ctx, el, origin, scale, colour, all = false) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  if (typeof colour === 'string') ctx.fillStyle = colour; // or a function that looks at the element
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const cs = getComputedStyle(node.parentElement);
    if (cs.visibility === 'hidden' && !all) continue;
    const size = parseFloat(cs.fontSize);
    if (typeof colour === 'function') ctx.fillStyle = colour(node.parentElement);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${size * scale}px ${cs.fontFamily}`;
    const m = ctx.measureText('Hg');
    const asc = m.fontBoundingBoxAscent / scale, desc = m.fontBoundingBoxDescent / scale;
    for (let i = 0; i < node.length; i++) {
      const ch = node.data[i];
      if (/\s/.test(ch)) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getClientRects()[0];
      if (!r || !r.width) continue;
      // the client rect of a glyph is its font box, whatever the line height is
      const base = r.top + (r.height - (asc + desc)) / 2 + asc;
      ctx.fillText(ch, (r.left - origin.left) * scale, (base - origin.top) * scale);
    }
  }
}

// Light or dark: an explicit choice wins, then the viewer, then the system.
export function themeState(onChange) {
  const root = document.documentElement;
  const media = matchMedia('(prefers-color-scheme: dark)');
  let own = new URLSearchParams(location.search).get('look');
  const read = () => own || root.dataset.theme || (media.matches ? 'dark' : 'light');
  let now = read();
  root.dataset.look = now;
  const update = () => {
    const next = read();
    if (next === now) return;
    now = next;
    root.dataset.look = now;
    onChange(now);
  };
  media.addEventListener('change', update);
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  return {
    get now() { return now; },
    set(v) { own = v; update(); },
    toggle() { own = now === 'dark' ? 'light' : 'dark'; update(); },
  };
}

// One clock. In the browser it follows the display; while recording it is stepped by hand,
// so a frame on a slow machine is the same frame as on a fast one.
export function clock(frame, waits = false) { // waits: not before the page says it is ready. A theme can arrive while the fonts are still loading
  const manual = new URLSearchParams(location.search).has('rec');
  let id = 0, last = 0, t = 0, awake = false;
  const tick = (now) => {
    id = 0;
    const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
    last = now;
    t += dt;
    if (frame(t, dt) !== false) id = requestAnimationFrame(tick);
    else { awake = false; last = 0; }
  };
  const api = {
    get t() { return t; },
    manual,
    wake() { if (manual || awake || (waits && !document.documentElement.dataset.ready)) return; awake = true; last = 0; id = requestAnimationFrame(tick); },
    stop() { cancelAnimationFrame(id); id = 0; awake = false; last = 0; },
    step(dt = 1 / 60, n = 1, show = true) { for (let i = 0; i < n; i++) { t += dt; frame(t, dt, show && i === n - 1); } },
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? api.stop() : api.wake()));
  return api;
}
