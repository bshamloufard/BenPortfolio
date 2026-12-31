// The site's one material: a silk ribbon made of individual threads, drawn in WebGL2.
// A pose is a centre line and an across vector for each stripe; the GPU lays the threads.
// Quads are painted in path order, so a ribbon can pass over itself without a depth buffer.

// How the light falls in each theme: key, ambient, gloss, dark ground; then the colour and strength of the shadow.
export const LIGHTING = {
  light: { tone: [0.66, 0.41, 0.6, 0], shadow: [0.13, 0.17, 0.25, 0.42] },
  dark: { tone: [0.74, 0.2, 0.62, 1], shadow: [0, 0, 0, 0.55] },
};

const VERTEX = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
layout(location=0) in uint id;   // side | sample << 1 | stripe << 11 | backing << 16 | part of the way to the next sample << 17
layout(location=1) in vec2 lane; // position across the stripe, thread pitch
uniform sampler2D pose, ink, shade, photoA, photoB;
uniform int samples, stripes, parts, pass;
uniform vec2 view, light; uniform float dpr;
uniform vec4 tone;               // key, ambient, gloss, dark ground
uniform vec4 weave;              // open, thread width, engraving, photo colour
uniform float both, dusk;        // dyed on both faces, strength of the shadow
uniform vec4 frame, lookA, lookB; // photo rectangle, then for each photo: centre x, share of its width in view, centre y, aspect
uniform vec3 curveA, curveB;     // how each photo is exposed: exponent, then the values that weave as solid dye and as bare silk
uniform float swap;              // 0 shows photo A, 1 shows photo B; in between, B is being woven in from the left
uniform vec3 back, silk;
out vec4 vInk, vEdge; // Nothing is "flat": for that, Apple devices rewrite every index on every draw.

vec4 at(int k,int g){ return texelFetch(pose,ivec2(clamp(k,0,samples-1),g),0); }
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec3 photo(sampler2D map,vec4 look,vec2 uv){ return textureLod(map,vec2(look.x+uv.x*look.y,clamp(look.z+uv.y*look.y*look.w*frame.w/frame.z,.01,.99)),0.).rgb; }
float hash(float n){ return fract(sin(n*12.9898)*43758.5453); }
// 1 where the path runs on smoothly from p into q, 0 where it is folded.
float flows(vec2 p,vec2 q){ float l=length(p)*length(q); return l<1e-6?1.:smoothstep(.5,.9,dot(p,q)/l); }

void main(){
  float side=(id&1u)==0u?-1.:1., v=lane.x, t=float(id>>17)/float(parts); int k=int((id>>1)&1023u), g=int((id>>11)&31u); bool backing=((id>>16)&1u)>0u;
  // From one sample to the next, the ribbon follows the smooth curve that runs through all of them (Catmull-Rom), except at a fold.
  vec4 a=at(k-1,g), b=at(k,g), c=at(k+1,g), d=at(k+2,g); float f0=flows(b.xy-a.xy,c.xy-b.xy), f1=flows(c.xy-b.xy,d.xy-c.xy), flow=t>0.?f0*f1:f0;
  vec4 m0=mix(c-b,(c-a)*.5,f0), m1=mix(c-b,(d-b)*.5,f1), e2=3.*(c-b)-2.*m0-m1, e3=2.*(b-c)+m0+m1, here=b+t*(m0+t*(e2+t*e3)), on=m0+t*(2.*e2+3.*t*e3);
  vec2 p=here.xy+v*here.zw, t1=p-a.xy-v*a.zw, t2=c.xy+v*c.zw-p; if(k==0)t1=t2; if(k==samples-1)t2=t1; if(t>0.)t1=t2=on.xy+v*on.zw;
  vec2 T=normalize(normalize(t1+1e-5)+normalize(t2+1e-5)+1e-5), N=vec2(-T.y,T.x);
  float wide=max(length(here.zw),1e-4); vec2 D=here.zw/wide; float s=T.x*D.y-T.y*D.x, co=dot(T,D), pitch=abs(s)*wide*lane.y;

  float along=(float(k)+t+.5)/float(samples), rows=float(stripes);
  vec4 dye=textureLod(ink,vec2(along,(float(g)+.5)/(rows+1.)),0.), mean=textureLod(ink,vec2(along,(rows+.5)/(rows+1.)),0.), sh=textureLod(shade,vec2(along,(float(g)+.5)/rows),0.);
  // Seen edge-on, a stripe is finer than a pixel, so its colour settles to the average.
  vec3 base=lin(mix(mean.rgb,dye.rgb,smoothstep(.3,1.3,abs(s)*wide*dpr))); float alpha=dye.a;
  float hw=mix(max(pitch*.5+.3/dpr,.5/dpr),weave.y,weave.x);
  if(weave.z>.001){ // Engraving: the thickness of each thread carries a photograph.
    vec2 uv=(p-frame.xy)/frame.zw; float old=smoothstep(swap*1.3-.3,swap*1.3,uv.x+.5+.03*sin(lane.x*90.+float(g)*4.));
    vec3 im=mix(photo(photoB,lookB,uv),photo(photoA,lookA,uv),old), curve=mix(curveB,curveA,old); float lum=smoothstep(curve.y,curve.z,pow(dot(im,vec3(.3,.59,.11)),curve.x));
    vec3 woven=mix(base*1.35,lin(silk),smoothstep(.30,.92,lum)); if(backing) woven=base*.42;
    hw=mix(hw,mix(max(.10,(.08+.92*lum)*pitch*.54),pitch*.5+.35/dpr,weave.w),weave.z); base=mix(base,mix(woven,lin(pow(im,vec3(.5+.48*curve.x))),backing?weave.w*.5:weave.w),weave.z);
  }
  // A flat band turning in space: the pen angle decides how far it faces us.
  float face=s<0.?-1.:1.; vec3 n=normalize(vec3(co*T.y*.8,-co*T.x*.8,s)*face), t3=vec3(T,0.), b3=vec3(N*s,co);
  vec3 L=normalize(vec3(-.34+light.x,-.52+light.y,.82)), H=normalize(L+vec3(0,0,1)), R=normalize(vec3(.7,.5,.4));
  float id1=float(g)*7.+v*91., row=(float(g)+v)*13., strand=mix(hash(floor(row)),hash(floor(row)+1.),smoothstep(0.,1.,fract(row)))-.5, own=hash(id1)-.5;
  float hT=dot(H,t3)+strand*.10+own*.05, sT=hT/.40, sB=dot(H,b3)/.62, sheen=exp(-2.*(sT*sT+sB*sB)/(1.+max(dot(H,n),0.))), streak=exp(-hT*hT/.012)*exp(-sB*sB*1.4);
  vec3 skin=mix(base,mix(base,lin(back),.84),step(0.,s)*(1.-weave.x)*(1.-both)); float slub=.972+.055*own+.03*strand;
  vec3 lit=skin*(tone.y*vec3(.94,.99,1.08)+tone.x*max(dot(n,L),0.)*vec3(1.03,1.,.95)+.20*max(dot(n,R),0.))*slub+mix(skin,vec3(1.),.20)*(sheen*.62+streak*.5)*tone.z;
  lit/=1.+max(max(lit.r,max(lit.g,lit.b))-.92,0.)*.80; lit*=mix(.34,1.,mix(sh.r,sh.g,v+.5));
  vec3 col=mix(lit,base,weave.x); if(backing){ col*=mix(.96,1.,weave.x); alpha*=1.-weave.x*(1.-weave.z); }

  float aa=.75/dpr, w=max(hw,.5/dpr), lean=max(abs(s),.25);
  if(backing){ // It ends where the outermost thread does, just as softly. Under a picture it reaches a little further, as a hem.
    float reach=wide*(.5+.5*lane.y*weave.z); w=abs(s)*reach; aa/=lean; hw=reach-.5*wide+aa; aa*=abs(s);
  }else{ // Threads overlap a little, but the outermost keeps to its own stripe.
    alpha*=min(1.,hw/w); float rim=step(.5-.6*lane.y,abs(v))*sign(v)*.15/dpr*(1.-weave.x)*(1.-weave.z); p-=D*rim/lean; w-=abs(rim);
  }
  // Every thread is cut along the same line across the ribbon, so joints never show. Along a mitred stretch that line can
  // run through pixel centres by the dozen, where rounding would treat each thread differently, so there it is kept between them.
  if(max(abs(T.x),abs(T.y))>.9999&&abs(D.x+D.y)<1e-4&&k>0&&k<samples-1){ float line=(p.x+p.y)*dpr; p+=T*(floor(line)+.5-line)/dpr/(T.x+T.y); }
  vec2 cut=N+T*co*s/(s*s+mix(.06,.002,flow)), q=p+side*(backing?D*hw:cut*(w+aa));
  if(pass==1) alpha*=dusk;
  vInk=vec4(pass==1?vec3(0.):pow(max(col,0.),vec3(1./2.2)),alpha); vEdge=vec4(side*(w+aa),w,1.-weave.x,backing?1.:0.);
  vec2 clip=q/view*2.-1.; gl_Position=vec4(clip.x,-clip.y,0.,1.);
}`;

const FRAGMENT = `#version 300 es
precision highp float; in vec4 vInk, vEdge; uniform float dpr; out vec4 o;
void main(){
  float a=clamp((vEdge.y-abs(vEdge.x))*dpr+.5,0.,1.)*vInk.a, r=min(abs(vEdge.x)/max(vEdge.y,1e-3),1.);
  if(vEdge.w>.5){ o=vec4(vInk.rgb*a,a); return; }
  float thread=mix(1.,mix(.86,1.,sqrt(1.-r*r)),smoothstep(.9,2.4,vEdge.y*dpr)*vEdge.z);
  o=vec4(vInk.rgb*thread*a,a);
}`;

const COVER = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); uv=p*.5+.5; gl_Position=vec4(p,0.,1.); }`;
const BLUR = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform vec2 dir, shift; uniform vec4 tint; uniform float grain; out vec4 o;
void main(){ vec2 at=uv+shift; float a=texture(src,at).a*.227; float w[4]=float[4](.194,.121,.054,.016);
  for(int i=0;i<4;i++){ vec2 d=dir*float(i+1)*1.35; a+=(texture(src,at+d).a+texture(src,at-d).a)*w[i]; }
  a=a*tint.a; if(a>.002) a+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*grain; o=vec4(tint.rgb*a,a); }`;

const GLASS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D behind; uniform vec2 view, light; uniform vec2 a,b,c; uniform float round_, bevel, alpha, dark, dpr; uniform int pass; uniform vec3 ground; out vec4 o;
float tri(vec2 p){ vec2 e0=b-a,e1=c-b,e2=a-c,v0=p-a,v1=p-b,v2=p-c;
  vec2 q0=v0-e0*clamp(dot(v0,e0)/dot(e0,e0),0.,1.),q1=v1-e1*clamp(dot(v1,e1)/dot(e1,e1),0.,1.),q2=v2-e2*clamp(dot(v2,e2)/dot(e2,e2),0.,1.); float s=sign(e0.x*e2.y-e0.y*e2.x);
  vec2 d=min(min(vec2(dot(q0,q0),s*(v0.x*e0.y-v0.y*e0.x)),vec2(dot(q1,q1),s*(v1.x*e1.y-v1.y*e1.x))),vec2(dot(q2,q2),s*(v2.x*e2.y-v2.y*e2.x))); return -sqrt(d.x)*sign(d.y)-round_; }
vec4 look(vec2 p){ return texture(behind,vec2(p.x/view.x,1.-p.y/view.y)); }
void main(){
  vec2 p=vec2(uv.x,1.-uv.y)*view; float d=tri(p);
  if(pass==0){ float r=(tri(p-vec2(3.,18.))+26.)/88., s=pow(clamp(1.-r,0.,1.),2.4)*mix(.34,.6,dark)*alpha, g=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/160.; if(s<.004) discard; s=max(0.,s+g); o=vec4(mix(vec3(.13,.17,.25),vec3(0.),dark)*s,s); return; }
  float edge=clamp(.5-d*dpr,0.,1.); if(edge<=0.) discard;
  vec2 e=vec2(.6,0.), n=normalize(vec2(tri(p+e.xy)-tri(p-e.xy),tri(p+e.yx)-tri(p-e.yx))+1e-5);
  float x=clamp(-d/bevel,0.,1.), slope=1.-x, lift=slope*slope*(3.-2.*slope); vec2 bend=-n*lift*bevel*1.25, at=p+vec2(-.096,.08)*bevel;
  vec4 r=look(at+bend*.90), g=look(at+bend), bl=look(at+bend*1.12); vec3 through=vec3(r.r,g.g,bl.b)+ground*(1.-vec3(r.a,g.a,bl.a));
  vec2 L=normalize(vec2(-.55,-.83)+light*1.4); float facing=dot(n,L), rim=exp(-pow((-d-1.1)/.95,2.)), inner=exp(-pow((-d-bevel)/1.5,2.));
  float hot=smoothstep(.35,1.,facing), cool=smoothstep(.2,1.,-facing), wash=smoothstep(1.,.0,dot((p-(a+b+c)/3.)/length(a-b),-L)*.9+.5);
  vec3 body=through*mix(vec3(.955,.972,.985),vec3(1.05,1.07,1.10),dark); body+=mix(.10,.055,dark)*(1.-wash)+dark*vec3(.012,.018,.032)+lift*(hot*mix(.34,.30,dark)-cool*mix(.16,.02,dark));
  body+=rim*(mix(.25,.50,dark)+hot*.5)-rim*cool*mix(.42,.0,dark)+inner*mix(.16,.09,dark)*(.4+hot);
  o=vec4(clamp(body,0.,1.),1.)*edge*alpha;
}`;

// Browsers compile programs side by side as long as nobody asks how they turned out, so first start them all.
function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ].map(([type, source]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
    return s;
  });
  gl.linkProgram(p);
  p.check = () => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(shaders.map(s => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(p));
  };
  const cache = new Map();
  p.at = name => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
    return cache.get(name);
  };
  return p;
}

export class Silk {
  constructor(canvas, options = {}) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
      ...options,
    });
    if (!gl) throw new Error('WebGL2 is not available');
    Object.assign(this, {
      canvas,
      gl,
      ribbons: [],
      light: [0, 0],
      frame: [0, 0, 1, 1],
      looks: [
        [0, 0.3, 0.5, 0.5],
        [0, 0.3, 0.5, 0.5],
      ],
      curves: [
        [0.62, 0.03, 0.8],
        [0.62, 0.03, 0.8],
      ],
      swap: 0,
      coarse: false,
    });
    this.cloth = program(gl, VERTEX, FRAGMENT);
    this.blur = program(gl, COVER, BLUR);
    this.glass = program(gl, COVER, GLASS);
    [this.cloth, this.blur, this.glass].forEach(p => p.check());
    this.blank = gl.createVertexArray();
    this.blankPhoto = this.texture(gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    this.photos = [null, null];
  }

  texture(internal, w, h, format, type, data, filter = this.gl.NEAREST) {
    const { gl } = this,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, filter],
      [gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    return t;
  }

  // threads: how many each stripe holds. samples: points along the ribbon (1023 at most), each drawn in so many parts.
  // flat: it never passes over itself.
  ribbon(threads, samples, parts = 2, flat = false) {
    const { gl } = this,
      G = threads.length,
      rows = threads.map((n, g) => [g, 0, 1 / n, 1]); // an opaque backing for each stripe
    threads.forEach((n, g) => {
      for (let i = 0; i < n; i++) rows.push([g, (i + 0.5) / n - 0.5, 1 / n, 0]);
    });
    const steps = (samples - 1) * parts + 1,
      vertices = new ArrayBuffer(rows.length * steps * 24),
      ids = new Uint32Array(vertices),
      lanes = new Float32Array(vertices);
    let o = 0;
    for (const [g, v, pitch, backing] of rows)
      for (let n = 0; n < steps; n++)
        for (let side = 0; side < 2; side++) {
          ids[o] = side | (Math.floor(n / parts) << 1) | (g << 11) | (backing << 16) | ((n % parts) << 17);
          lanes[o + 1] = backing ? side - 0.5 : v;
          lanes[o + 2] = pitch;
          o += 3;
        }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    // Quads are laid step by step along the ribbon: so many rows of them, each so many parts long.
    // A flat one is laid thread by thread, so where its quads meet, one thread never shows through the next.
    const lay = (count, skip) => {
      const quads = (steps - 1) / skip,
        index = new Uint32Array(count * quads * 6),
        vao = gl.createVertexArray();
      for (let q = 0, i = 0; q < count * quads; q++) {
        const n = flat ? q % quads : Math.floor(q / count),
          r = flat ? Math.floor(q / quads) : q % count,
          a = (r * steps + n * skip) * 2,
          b = a + skip * 2;
        index[i++] = a;
        index[i++] = a + 1;
        index[i++] = b;
        index[i++] = a + 1;
        index[i++] = b + 1;
        index[i++] = b;
      }
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 12, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 12, 4);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, step: count * 6, quads };
    };
    const pose = new Float32Array(samples * G * 4),
      ink = new Uint8Array(samples * (G + 1) * 4),
      shade = new Uint8Array(samples * G * 4).fill(255);
    const ribbon = {
      full: lay(rows.length, 1),
      coarse: () => (ribbon.plain ||= lay(rows.length, parts)), // for a device that cannot keep up
      solid: lay(G, parts), // a shadow needs only the backing
      samples,
      parts,
      stripes: G,
      pose,
      ink,
      shade,
      from: 0,
      to: 1,
      shadow: 1,
      weave: [0, 0.4, 0, 0, 0],
      tPose: this.texture(gl.RGBA32F, samples, G, gl.RGBA, gl.FLOAT, pose),
      tInk: this.texture(gl.RGBA8, samples, G + 1, gl.RGBA, gl.UNSIGNED_BYTE, ink, gl.LINEAR),
      tShade: this.texture(gl.RGBA8, samples, G, gl.RGBA, gl.UNSIGNED_BYTE, shade, gl.LINEAR),
    };
    this.ribbons.push(ribbon);
    return ribbon;
  }

  resize(w, h, dpr) {
    const { gl, canvas } = this;
    Object.assign(this, { w, h, dpr });
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    for (const s of this.soft || []) {
      gl.deleteTexture(s.t);
      gl.deleteFramebuffer(s.f);
    }
    const sw = Math.max(8, Math.round(w / 5)),
      sh = Math.max(8, Math.round(h / 5));
    this.soft = [0, 1].map(() => {
      const t = this.texture(gl.RGBA8, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.LINEAR),
        f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w: sw, h: sh };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // source is an image, or a video that is playing. Pass a texture back in to replace what it shows.
  picture(source, t) {
    const { gl } = this,
      fresh = !t;
    t ||= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (!fresh) return t;
    // A panorama wraps round; an ordinary picture is mirrored, so its edge never shows.
    const wraps = (source.naturalWidth || source.videoWidth) === 2 * (source.naturalHeight || source.videoHeight);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, wraps ? gl.REPEAT : gl.MIRRORED_REPEAT],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    return t;
  }

  upload(r) {
    const { gl } = this,
      set = (t, w, h, type, data) => {
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, type, data);
      };
    set(r.tPose, r.samples, r.stripes, gl.FLOAT, r.pose);
    set(r.tInk, r.samples, r.stripes + 1, gl.UNSIGNED_BYTE, r.ink);
    set(r.tShade, r.samples, r.stripes, gl.UNSIGNED_BYTE, r.shade);
  }

  paint(r, pass) {
    const { vao, step, quads } = pass ? r.solid : this.coarse ? r.coarse() : r.full,
      a = Math.max(0, Math.floor(r.from * quads)),
      b = Math.min(quads, Math.ceil(r.to * quads));
    if (b <= a) return;
    const { gl, cloth, theme } = this,
      u = cloth.at;
    gl.useProgram(cloth);
    [r.tPose, r.tInk, r.tShade, ...this.photos.map(t => t || this.blankPhoto)].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.activeTexture(gl.TEXTURE0);
    ['pose', 'ink', 'shade', 'photoA', 'photoB'].forEach((name, i) => gl.uniform1i(u(name), i));
    gl.uniform1i(u('samples'), r.samples);
    gl.uniform1i(u('stripes'), r.stripes);
    gl.uniform1i(u('parts'), r.parts);
    gl.uniform1i(u('pass'), pass);
    gl.uniform2f(u('view'), this.w, this.h);
    gl.uniform1f(u('dpr'), pass ? 0.25 : this.dpr);
    gl.uniform2fv(u('light'), this.light);
    gl.uniform4fv(u('lookA'), this.looks[0]);
    gl.uniform4fv(u('lookB'), this.looks[1]);
    gl.uniform3fv(u('curveA'), this.curves[0]);
    gl.uniform3fv(u('curveB'), this.curves[1]);
    gl.uniform1f(u('swap'), this.swap);
    gl.uniform4fv(u('tone'), theme.tone);
    gl.uniform4f(u('weave'), ...r.weave.slice(0, 4));
    gl.uniform1f(u('both'), r.weave[4]);
    gl.uniform1f(u('dusk'), r.shadow * (1 - r.weave[0]));
    gl.uniform4fv(u('frame'), this.frame);
    gl.uniform3fv(u('back'), theme.back);
    gl.uniform3fv(u('silk'), theme.silk);
    gl.bindVertexArray(vao);
    gl.drawElements(gl.TRIANGLES, (b - a) * step, gl.UNSIGNED_INT, a * step * 4);
  }

  // prism = { corners, side, alpha }: pass 0 lays its shadow, pass 1 copies the picture so far and bends it.
  lens(pass) {
    const { gl, canvas, dpr, theme } = this,
      { corners, side, alpha } = this.prism,
      u = this.glass.at,
      pad = 90,
      xs = corners.map(c => c[0]),
      ys = corners.map(c => c[1]);
    const x0 = Math.max(0, Math.floor((Math.min(...xs) - pad) * dpr)),
      x1 = Math.min(canvas.width, Math.ceil((Math.max(...xs) + pad) * dpr)),
      y0 = Math.max(0, Math.floor(canvas.height - (Math.max(...ys) + pad) * dpr)),
      y1 = Math.min(canvas.height, Math.ceil(canvas.height - (Math.min(...ys) - pad) * dpr));
    if (alpha < 0.01 || x1 <= x0 || y1 <= y0) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (pass) {
      if (!this.copy || this.copy.w !== canvas.width || this.copy.h !== canvas.height) {
        if (this.copy) gl.deleteTexture(this.copy.t);
        this.copy = {
          t: this.texture(gl.RGBA8, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.LINEAR),
          w: canvas.width,
          h: canvas.height,
        };
      }
      gl.bindTexture(gl.TEXTURE_2D, this.copy.t);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x0, y0, x1 - x0, y1 - y0);
    }
    gl.useProgram(this.glass);
    gl.uniform1i(u('behind'), 0);
    gl.uniform1i(u('pass'), pass);
    gl.uniform2f(u('view'), this.w, this.h);
    gl.uniform2fv(u('light'), this.light);
    gl.uniform1f(u('dpr'), dpr);
    ['a', 'b', 'c'].forEach((name, i) => {
      const m = [0, 1].map(n => (corners[0][n] + corners[1][n] + corners[2][n]) / 3),
        r = side * 0.045;
      const d = Math.hypot(corners[i][0] - m[0], corners[i][1] - m[1]),
        k = 1 - (r * 2) / d;
      gl.uniform2f(u(name), m[0] + (corners[i][0] - m[0]) * k, m[1] + (corners[i][1] - m[1]) * k);
    });
    gl.uniform1f(u('round_'), side * 0.045);
    gl.uniform1f(u('bevel'), side * 0.085);
    gl.uniform1f(u('alpha'), alpha);
    gl.uniform1f(u('dark'), theme.tone[3]);
    gl.uniform3fv(u('ground'), theme.ground);
    gl.bindVertexArray(this.blank);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, y0, x1 - x0, y1 - y0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }

  render() {
    const {
        gl,
        canvas,
        theme,
        dpr,
        soft: [p, q],
      } = this,
      live = this.ribbons.filter(r => r.to > r.from);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    live.forEach(r => this.upload(r));
    // Everything off the screen comes first, so the screen itself is drawn in one go.
    const screen = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
    };
    const casts = live.filter(r => r.shadow > 0.01 && r.weave[0] < 0.9);
    if (casts.length) {
      // The silhouette, blurred at a fifth of the size, is the shadow on the ground.
      gl.bindFramebuffer(gl.FRAMEBUFFER, p.f);
      gl.viewport(0, 0, p.w, p.h);
      gl.clear(gl.COLOR_BUFFER_BIT);
      casts.forEach(r => this.paint(r, 1));
      gl.useProgram(this.blur);
      gl.bindVertexArray(this.blank);
      gl.disable(gl.BLEND);
      const u = this.blur.at;
      gl.uniform1i(u('src'), 0);
      const pass = (from, to, dx, dy, tint = [0, 0, 0, 1]) => {
        if (to) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
          gl.viewport(0, 0, to.w, to.h);
        } else screen();
        gl.bindTexture(gl.TEXTURE_2D, from.t);
        gl.uniform2f(u('dir'), dx / p.w, dy / p.h);
        gl.uniform2f(u('shift'), to ? 0 : -2 / this.w, to ? 0 : 13 / this.h);
        gl.uniform1f(u('grain'), to ? 0 : 1.6 / 255);
        gl.uniform4fv(u('tint'), tint);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      pass(p, q, 1, 0);
      pass(q, p, 0, 1);
      pass(p, q, 2.1, 0);
      gl.enable(gl.BLEND);
      pass(q, null, 0, 2.1, theme.shadow);
    } else screen();
    if (this.prism) this.lens(0);
    live.forEach(r => this.paint(r, 0));
    if (this.prism) this.lens(1);
    gl.bindVertexArray(null);
  }
}
