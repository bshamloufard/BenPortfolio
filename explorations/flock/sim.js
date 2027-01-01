// A murmuration. Nobody leads: each bird only feels the birds right around it.
//
//   drop   every bird writes its velocity, its flash phase and its fear into a coarse 3D grid
//   blur   the grid is smoothed, so a cell knows its neighbourhood
//   fly    every bird reads the grid back and decides where to turn
//   birds  far birds are single squares, near ones are 7 x 5 pixel birds that beat their wings
//
// Positions live in RGBA32UI (every WebGL2 device can render to it), so nothing depends on float targets
// except the grid, which needs blending.
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
uniform ivec3 uGrid; uniform ivec2 uTiles; uniform vec3 uWorld; uniform float uLens;
uint hu(uint x){x^=x>>16u;x*=0x7feb352du;x^=x>>15u;x*=0x846ca68bu;x^=x>>16u;return x;}
float idf(ivec2 p,uint k){return float(hu(uint(p.x)+uint(p.y)*4096u+k*7919u)>>8u)/16777216.;}
vec4 rd(usampler2D t, ivec2 p){return uintBitsToFloat(texelFetch(t,p,0));}
ivec2 slot(ivec3 v){return v.xy+ivec2(v.z%uTiles.x,v.z/uTiles.x)*uGrid.xy;}
vec4 at(sampler2D t, ivec3 v){return texelFetch(t,slot(clamp(v,ivec3(0),uGrid-1)),0);}
vec4 field(sampler2D t, vec3 p){
  vec3 g=p/uWorld*vec3(uGrid)-.5; ivec3 i=ivec3(floor(g)); vec3 f=g-vec3(i); ivec2 o=ivec2(1,0);
  vec4 a=mix(mix(at(t,i),at(t,i+o.xyy),f.x),mix(at(t,i+o.yxy),at(t,i+o.xxy),f.x),f.y);
  vec4 b=mix(mix(at(t,i+o.yyx),at(t,i+o.xyx),f.x),mix(at(t,i+o.yxx),at(t,i+o.xxx),f.x),f.y);
  return mix(a,b,f.z);
}
float lens(float z){return 1./(1.+(z-uWorld.z*.5)*uLens);}
vec2 seen(vec3 p){return (p.xy-uWorld.xy*.5)*lens(p.z)+uWorld.xy*.5;}
`;

export const FLY = HEAD + `
uniform usampler2D uP,uV; uniform sampler2D uField,uMood,uPerch;
uniform float uDt,uT,uSpeed,uRho,uTurn,uFold,uCalm,uNight,uClear,uLone; uniform vec2 uLag; uniform int uPerches;
uniform vec4 uHawk,uRule; uniform vec3 uHome,uRoom; uniform vec4 uBox[14]; uniform int uBoxes,uNames;
layout(location=0) out uvec4 oP; layout(location=1) out uvec4 oV;   // xyz + phase, velocity + fear
void main(){
  ivec2 id=ivec2(gl_FragCoord.xy); vec4 P=rd(uP,id), V=rd(uV,id); vec3 p=P.xyz, v=V.xyz; float phase=P.w, fear=V.w;
  float r1=idf(id,1u), r2=idf(id,2u);
  if(fear<0.){                                                        // still sitting on the letters: wait for your turn
    fear+=uDt; if(fear<0.){ oP=floatBitsToUint(P); oV=floatBitsToUint(vec4(0.,0.,0.,fear)); return; }
    fear=.7; v=vec3((r1-.5)*1.2,-1.,(r2-.5)*2.4)*uSpeed*1.5;
  }
  vec3 e=uWorld/vec3(uGrid); vec4 f=field(uField,p), m=field(uMood,p); float rho=f.w;
  vec3 g=vec3(field(uField,p+vec3(e.x,0,0)).w-field(uField,p-vec3(e.x,0,0)).w, field(uField,p+vec3(0,e.y,0)).w-field(uField,p-vec3(0,e.y,0)).w, field(uField,p+vec3(0,0,e.z)).w-field(uField,p-vec3(0,0,e.z)).w);
  vec3 d=v/uSpeed*.6; bool lone=r2>uLone;                            // a few keep to themselves, close to you
  if(rho>.05) d+=normalize(f.xyz+1e-4)*uRule.x*(lone?.1:1.);                       // fly like the birds around you
  if(!lone) d+=g/(rho+.6)*uRule.y*(rho<uRho?1.:-min(4.,(rho-uRho)/uRho));       // stay together, never too close
  float s=uT*.17; vec3 k=(p-uWorld*.5)/min(uWorld.x,uWorld.y)*6.2831853*uFold;  // the air: a slow Beltrami flow that folds the flock
  float A=1.+.5*sin(s*1.7),B=1.+.5*sin(s*1.1+2.),C=1.+.5*sin(s*1.4+4.);
  d+=uRule.w*vec3(A*sin(k.z+s*2.)+C*cos(k.y-s),B*sin(k.x+s*1.3)+A*cos(k.z+s*2.),C*sin(k.y-s)+B*cos(k.x+s*1.3));
  vec3 h=lone?(vec3(uHome.xy+(vec2(r1,idf(id,3u))-.5)*uWorld.xy*vec2(1.,.52),uWorld.z*(.04+.22*idf(id,4u)))-p)/(uRoom*vec3(.42,.36,.3)):(uHome-p)/uRoom; float far=dot(h,h); d+=h*uRule.z*(.3+far*far*3.);
  vec2 q=seen(p);                                                     // words are solid: fly around them
  vec2 soon=q+v.xy*lens(p.z)*.22;                                     // and they look ahead, so they turn in time
  for(int i=0;i<uBoxes;i++){ vec2 c=(uBox[i].xy+uBox[i].zw)*.5, o=soon-c;
    if(i<uNames){ vec2 e=soon-clamp(soon,uBox[i].xy,uBox[i].zw); float r=length(e); if(r<.5){e=vec2(.15*o.x,o.y);r=.5;} d.xy+=normalize(e+1e-3)*7.*exp(-r*r/(uClear*uClear)); }
    else { vec2 h=((uBox[i].zw-uBox[i].xy)*.5+uClear)*1.22, e=o/h; float r=dot(e,e); d.xy+=normalize(e/h+1e-5)*8.*exp(-r*r); } }      // the small print is passed in a curve
  vec2 c=q-uHawk.xy; float r=length(c)+1e-3, w=uHawk.w*exp(-r*r/(uHawk.z*uHawk.z));   // a fast finger is a hawk
  fear=max(max(fear-uDt*1.1,0.),max(w,rho>.05?min(1.,m.z/rho*1.02)-.03:0.));          // and fear is contagious
  d+=vec3(c/r,(p.z-uWorld.z*.5)/uWorld.z*2.)*w*7.;
  float speed=uSpeed*(.85+.3*r1)*(1.+1.5*fear), turn=uTurn*(1.+2.5*fear);
  v+=(normalize(d+1e-4)*speed-v)*(1.-exp(-turn*uDt));
  if(id.y<uPerches){ vec4 T=texelFetch(uPerch,id,0);                  // some birds have somewhere to be
    if(T.z>1.5||(T.z>.5&&uCalm>.15+.8*r2&&w<.05)){ vec3 to=vec3(T.xy,uWorld.z*.5)-p; float L=length(to); 
      float rush=T.z>1.5?14.:3.2; vec3 want=to*rush; float cap=T.z>1.5?3200.:uSpeed*2.4; if(length(want)>cap) want*=cap/length(want);
      v=mix(v,want,1.-exp(-uDt*(T.z>1.5?26.:7.))); if(L<.7){ v=vec3(0.); p=vec3(T.xy,uWorld.z*.5); fear=0.; } } }
  // night: every firefly keeps its own time, and nudges its neighbours towards it
  phase+=uDt*(2.3+.9*r2); if(rho>.05){ vec2 z=m.xy/rho; float lag=phase+uLag.x; phase+=uDt*uLag.y*(z.y*cos(lag)-z.x*sin(lag)); }
  if(w>.25) phase=0.; phase=mod(phase,6.2831853);
  oP=floatBitsToUint(vec4(p+v*uDt,phase)); oV=floatBitsToUint(vec4(v,fear));
}`;

export const DROP_V = HEAD + `
uniform usampler2D uP,uV; uniform int uRow; out vec4 a,b;
void main(){ ivec2 id=ivec2(gl_VertexID%uRow,gl_VertexID/uRow); vec4 P=rd(uP,id),V=rd(uV,id); a=vec4(V.xyz/64.,1.); b=vec4(cos(P.w),sin(P.w),max(V.w,0.),0.);
  ivec3 c=clamp(ivec3(P.xyz/uWorld*vec3(uGrid)),ivec3(0),uGrid-1); gl_Position=vec4((vec2(slot(c))+.5)/vec2(uGrid.xy*uTiles)*2.-1.,0.,1.); if(V.w<0.) gl_Position=vec4(9.,9.,9.,1.); gl_PointSize=1.; }`;
export const DROP_F = `#version 300 es
precision highp float; in vec4 a,b; layout(location=0) out vec4 oa; layout(location=1) out vec4 ob; void main(){oa=a;ob=b;}`;

export const BLUR = HEAD + `
uniform sampler2D uField,uMood; layout(location=0) out vec4 oa; layout(location=1) out vec4 ob;
void main(){ ivec2 q=ivec2(gl_FragCoord.xy); ivec3 v=ivec3(q%uGrid.xy,(q.x/uGrid.x)+(q.y/uGrid.y)*uTiles.x); oa=ob=vec4(0.);
  for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float k=float((2-abs(x))*(2-abs(y))*(2-abs(z)))/64.; ivec3 n=v+ivec3(x,y,z); oa+=at(uField,n)*k; ob+=at(uMood,n)*k; } }`;

export const BIRD_V = HEAD + `
uniform usampler2D uP,uV; uniform int uRow,uQuiets; uniform vec2 uRes; uniform float uDpr,uDot,uBird,uT,uNight; uniform vec3 uInk[4],uPaper,uMoon; uniform float uLone; uniform vec4 uQuiet[6];
flat out vec3 ink; flat out ivec2 px; flat out int pose; flat out float tilt;
void main(){
  ivec2 id=ivec2(gl_VertexID%uRow,gl_VertexID/uRow); vec4 P=rd(uP,id),V=rd(uV,id); vec3 p=P.xyz; float r1=idf(id,1u),r2=idf(id,2u);
  float f=lens(p.z); vec2 s=seen(p); bool sits=dot(V.xyz,V.xyz)<1.;
  float flash=smoothstep(.72,1.,cos(P.w)), glow=smoothstep(-.1,.75,cos(P.w-.7));
  bool over=uNight>.5&&length(s-uMoon.xy)<uMoon.z-1.; float u=uDot*pow(f,1.7)*(.8+.4*r1)*uDpr*(uNight>.5&&!over?.72+.5*flash:1.);
  int n=int(floor((f-1.08)*uBird*(.85+.3*r1)*(r2>uLone?1.45:1.)*uDpr+.5)); if(sits) n=max(1,int(floor(uDpr*.95+.5)));
  bool dot_=n<2&&!sits; int side=dot_?max(1,int(floor(u+.5))):n*7; px=ivec2(dot_?0:n,side);
  float t=fract(uT*(4.+3.*r2)*(1.+max(V.w,0.))+r1*17.); bool glide=V.w<.1&&fract(uT*.21+r2*9.)<(r2>uLone?.1:.3);
  pose=sits?3+int(r1*2.):glide?1:t<.3?0:t<.5?1:t<.8?2:1; tilt=clamp(V.x/160.,-1.,1.)*.4;
  vec2 q=floor(s*uDpr)+.5*float(side&1); if(sits) q=floor(s*uDpr)+vec2(.5*float(side&1),-1.5*float(n)+.5*float(side&1));
  vec2 r=uRes*uDpr; gl_Position=vec4(q.x/r.x*2.-1.,1.-q.y/r.y*2.,clamp((p.z/uWorld.z)*1.6-.8,-.99,.99),1.); gl_PointSize=float(side);
  if(f<=0.||f>3.2||V.w<0.) gl_Position=vec4(9.,9.,9.,1.);
  for(int i=0;i<uQuiets;i++) if(length(max(max(uQuiet[i].xy-s,s-uQuiet[i].zw),0.))<3.+14.*r1*r1) gl_Position=vec4(9.,9.,9.,1.);   // nobody flies in front of the small print
  vec3 day=V.w>.22?uInk[3]:f>.93?uInk[0]:uInk[2];
  vec3 night=over?uPaper:flash>.3?uInk[0]:glow>.7?uInk[1]:uInk[2]; ink=uNight>.5?night:sits?uInk[0]:day;
}`;
export const BIRD_F = `#version 300 es
precision highp float; flat in vec3 ink; flat in ivec2 px; flat in int pose; flat in float tilt; out vec4 o;
void main(){
  if(px.x>0){ ivec2 c=ivec2(gl_PointCoord*float(px.y))/px.x-3; int a=abs(c.x), y=c.y-int(round(tilt*float(c.x))); bool on;
    if(pose==0) on=(y==-2&&a==3)||(y==-1&&a==2)||(y==0&&a<=1);
    else if(pose==1) on=(y==0&&a<=3)||(y==1&&a==0);
    else if(pose==2) on=(y==0&&a<=1)||(y==1&&a==2)||(y==2&&a==3)||(y==-1&&a==0);
    else { ivec2 k=pose==3?c:ivec2(-c.x,c.y); on=(k.y==-2&&k.x>=0&&k.x<=1)||(k.y==-1&&k.x>=-1&&k.x<=2)||(k.y==0&&k.x>=-2&&k.x<=1)||(k.y==1&&k.x>=-3&&k.x<=0)||(k.y==2&&(k.x==-1||k.x==0)); }
    if(!on) discard; }
  o=vec4(ink,1.);
}`;

// The moon: one flat disc, its seas and craters set in dots. It is there so that there is something to fly in front of.
export const MOON = HEAD + `
uniform vec3 uMoon,uPaper,uFace,uSea; uniform float uDpr,uDot,uH; out vec4 o;
float b8(ivec2 p){p&=7;int x=p.x,y=p.y,q=x^y;int v=((q&1)<<5)|((y&1)<<4)|((q&2)<<2)|((y&2)<<1)|((q&4)>>1)|((y&4)>>2);return (float(v)+.5)/64.;}
float vn(vec2 p){ivec2 i=ivec2(floor(p)); vec2 f=p-vec2(i); f=f*f*(3.-2.*f); ivec2 k=i+512; return mix(mix(idf(k,5u),idf(k+ivec2(1,0),5u),f.x),mix(idf(k+ivec2(0,1),5u),idf(k+1,5u),f.x),f.y);}
void main(){
  float c=max(1.,floor(uDot*uDpr+.5)); ivec2 q=ivec2(gl_FragCoord.x,uH-gl_FragCoord.y)/int(c); vec2 p=(vec2(q)+.5)*c/uDpr, e=(p-uMoon.xy)/uMoon.z; float r=length(e);
  if(r>1.){ o=vec4(uPaper,1.); return; }
  vec2 b=e*(1.+.25*r*r); float sea=vn(b*1.7+vec2(3.1,8.4))*.6+vn(b*3.9+2.7)*.28+vn(b*9.+5.)*.12, t=.62*smoothstep(.5,.66,sea)+.5*smoothstep(.72,1.,r)-.06;   // flat seas, and a limb that turns away
  for(int i=0;i<9;i++){ vec2 h=vec2(idf(ivec2(i,3),1u),idf(ivec2(i,3),2u))*1.7-.85; float R=.03+.09*pow(idf(ivec2(i,3),3u),2.), d=length(b-h)/R; t+=d<1.?.3*smoothstep(.55,1.,d)*step(0.,dot(b-h,vec2(-.7,-.7)))-.12:-.2*smoothstep(2.6,1.,d)*step(.5,idf(ivec2(i,3),4u)); }
  o=vec4(t>b8(q)?uSea:uFace,1.);
}`;
