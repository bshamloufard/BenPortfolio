// Landscape evolution, the way geologists model it.
//   dh/dt = uplift - K * A^m * S        (stream power: water cuts where much of it falls steeply)
// A is the area that drains through a cell. Every cell hands its water to its lowest neighbour,
// so rivers are not drawn: they are whatever the land decides.
// State lives in RGBA32UI, which every WebGL2 device can render to. r: height, g: area, b: direction, a: uplift.
export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
const ivec2 N8[8]=ivec2[8](ivec2(1,0),ivec2(1,1),ivec2(0,1),ivec2(-1,1),ivec2(-1,0),ivec2(-1,-1),ivec2(0,-1),ivec2(1,-1));
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
`;
export const SEED = HEAD + `
uniform vec4 uBox[16]; uniform int uBoxes; uniform float uSeed,uCell,uShore,uBay; uniform vec2 uSize; layout(location=0) out uvec4 o;
void main(){
  vec2 p=vec2(gl_FragCoord.x,uSize.y-gl_FragCoord.y)*uCell;      // css px, y down
  float d=1e9;
  for(int i=0;i<uBoxes;i++){ vec2 q=max(uBox[i].xy-p,p-uBox[i].zw); q=max(q,0.); d=min(d,length(q)); }
  float n=fbm(p/150.+uSeed), n2=fbm(p/46.+uSeed*2.);
  float coast=d-uShore-uBay*(n*1.5-.35)-uBay*.35*(n2-.5);        // the words push the coast away
  float up=smoothstep(0.,150.,coast)*(.35+1.1*fbm(p/210.+uSeed*5.));
  up=coast<=0.?0.:max(up,.03);
  float h=up*(.5*fbm(p/50.+uSeed*3.))+.03*hash(p+uSeed);
  o=uvec4(floatBitsToUint(up<=0.?0.:h),floatBitsToUint(1.),8u,floatBitsToUint(up));
}`;
export const STEP = HEAD + `
uniform usampler2D uState; uniform float uK,uM,uDt,uDiff,uUp; uniform vec4 uFinger; layout(location=0) out uvec4 o;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy), mx=textureSize(uState,0)-1;
  uvec4 c=texelFetch(uState,p,0); float h=uintBitsToFloat(c.r), up=uintBitsToFloat(c.a);
  float A=1., best=0., hr=h, dr=1., lo=1e9, sum=0.; uint dir=8u;
  for(int i=0;i<8;i++){
    ivec2 q=p+N8[i]; bool out_=any(lessThan(q,ivec2(0)))||any(greaterThan(q,mx));
    if(out_) continue;
    uvec4 n=texelFetch(uState,q,0); float hn=uintBitsToFloat(n.r), L=(i&1)==1?1.41421:1.;
    float s=(h-hn)/L; if(s>best){best=s;dir=uint(i);hr=hn;dr=L;}
    lo=min(lo,hn); if((i&1)==0) sum+=hn-h;
    if(n.b==uint((i+4)&7)) A+=uintBitsToFloat(n.g);
  }
  float lift=up*uUp;
  if(uFinger.w!=0.){vec2 d=vec2(p)-uFinger.xy;float g=exp(-dot(d,d)/(uFinger.z*uFinger.z));lift+=uFinger.w*g;}
  if(lift<=0.){ o=uvec4(floatBitsToUint(h>.0?h*.9:0.),floatBitsToUint(A),dir,c.a); return; }
  float e=uK*pow(A,uM)*uDt/dr;
  float hh=(h+uDt*lift+e*hr)/(1.+e);
  if(dir==8u) hh=max(h+uDt*lift,lo+1e-4);
  hh+=uDiff*sum;
  o=uvec4(floatBitsToUint(max(hh,0.)),floatBitsToUint(A),dir,c.a);
}`;
export const SHOW = HEAD + `
uniform usampler2D uState; uniform vec2 uSize; uniform float uK2; uniform vec3 uPal[6]; uniform vec4 uTone; uniform vec2 uRiver; uniform int uNight; out vec4 o;
float H(ivec2 p){return uintBitsToFloat(texelFetch(uState,clamp(p,ivec2(0),ivec2(uSize)-1),0).r);}
float b8(ivec2 p){p&=7;int x=p.x,y=p.y,q=x^y;int v=((q&1)<<5)|((y&1)<<4)|((q&2)<<2)|((y&2)<<1)|((q&4)>>1)|((y&4)>>2);return (float(v)+.5)/64.;}
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy/uK2); uvec4 s=texelFetch(uState,c,0);
  float h=uintBitsToFloat(s.r),A=uintBitsToFloat(s.g),up=uintBitsToFloat(s.a);
  vec2 g=vec2(H(c+ivec2(1,0))-H(c-ivec2(1,0)),H(c+ivec2(0,1))-H(c-ivec2(0,1)))*.5*uTone.x;
  vec3 n=normalize(vec3(-g,1.)); vec3 L=normalize(vec3(-1.,1.,1.1));
  float l=dot(n,L);
  float sh=1.; vec2 q=vec2(c); float z=h; for(int i=1;i<14;i++){float t=float(i)*1.6; if(H(ivec2(q+L.xy*t/length(L.xy)))-h>t*uTone.w) {sh=0.;break;}}
  float k=b8(c); int id=0;
  float tone=clamp((l-uTone.y)/uTone.z,0.,1.); tone=mix(tone*.45,tone,sh);
  if(h<=.0){ id=0; }
  else if(A>uRiver.x*(1.+.0*k)){ id=A>uRiver.y?4:4; }
  else {
    float v=(1.-tone)*3.; int a=int(floor(v)); float f=fract(v);
    id=a+(f>k?1:0);
  }
  o=vec4(uPal[clamp(id,0,5)],1.);
}`;
