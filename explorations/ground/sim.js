// Landscape evolution, the way geologists model it.
//
//   dh/dt = uplift - K * A^m * S + D * laplace(h)          rivers cut, slopes creep
//   water = max(land, lowest neighbour's water + a little)  hollows fill until they spill
//
// A is the area that drains through a cell, S the slope it drains along. Every cell hands its water to one
// lower neighbour, so the rivers are not drawn: they are whatever the land decides. The words are the sea,
// which is why every river on the page ends at a line of text.
//
// State is RGBA32UI (every WebGL2 device can render to it):
//   r height   g draining area   a water level
//   b direction 0-7 (8 = nowhere) | rock hardness 6 bits << 4 | sea << 10 | uplift, or distance to the coast, 12 bits << 11 | fresh rock 9 bits << 23
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
const ivec2 N8[8]=ivec2[8](ivec2(1,0),ivec2(1,1),ivec2(0,1),ivec2(-1,1),ivec2(-1,0),ivec2(-1,-1),ivec2(0,-1),ivec2(1,-1));
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
uint hu(uint x){x^=x>>16u;x*=0x7feb352du;x^=x>>15u;x*=0x846ca68bu;x^=x>>16u;return x;}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
`;

export const SEED = HEAD + `
uniform vec4 uBox[16]; uniform vec2 uWay[5]; uniform float uValley; uniform int uBoxes; uniform float uSeed,uCell,uShore,uBay,uBig,uBend; uniform vec2 uSize; layout(location=0) out uvec4 o;
void main(){
  vec2 c=vec2(gl_FragCoord.x,uSize.y-gl_FragCoord.y), p=c*uCell;                  // css px, y down
  float d=0.; for(int i=0;i<uBoxes;i++){ vec2 q=max(max(uBox[i].xy-p,p-uBox[i].zw),0.); d+=exp(-length(q)/uBend); } d=-log(d+1e-30)*uBend;
  float n=fbm(p/(150.*uBig)+uSeed), m=fbm(p/40.+uSeed*2.);
  float coast=d-uShore-uBay*max(0.,n*1.7-.4)-uBay*.3*m;                            // the words keep the land at a distance
  float up=.25+1.5*smoothstep(.25,.75,fbm(p/(190.*uBig)+uSeed*5.)); up*=smoothstep(-10.,90.,coast);
  float h=max(coast,0.)*.012+.05*fbm(p/22.+uSeed*3.)+.02*hash(c);                  // already leaning towards the sea
  float v=1e4; for(int i=0;i<4;i++){ vec2 a=uWay[i],b=uWay[i+1],ab=b-a; float t=clamp(dot(p-a,ab)/dot(ab,ab),0.,1.); v=min(v,length(p-a-ab*t+vec2(noise(p/38.+uSeed),noise(p/38.+uSeed+9.))*44.-22.)); }
  float old=uValley*exp(-v*v/(2.*52.*52.)); up*=1.-.72*min(old,1.); h*=1.-.75*min(old,1.);
  uint rock=uint(clamp(.15+1.1*fbm(p/26.+uSeed*9.),0.,1.)*63.); bool sea=coast<=0.;
  uint far=uint(clamp(sea?-coast*16.:up*1000.,1.,4095.));
  o=uvec4(floatBitsToUint(sea?0.:h),floatBitsToUint(1.),8u|(rock<<4)|(sea?1024u:0u)|(far<<11),floatBitsToUint(sea?0.:h));
}`;

export const STEP = HEAD + `
uniform usampler2D uState; uniform float uK,uM,uDt,uDiff; uniform vec4 uFinger; layout(location=0) out uvec4 o;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy), mx=textureSize(uState,0)-1; uvec4 c=texelFetch(uState,p,0);
  float h=uintBitsToFloat(c.r), w=uintBitsToFloat(c.a); uint rnd=hu(uint(p.x)+uint(p.y)*4096u), dir=8u;
  float A=1., best=0., wr=w, dr=1., lo=1e9, sum=0.;
  for(int i=0;i<8;i++){
    ivec2 q=p+N8[i]; if(any(lessThan(q,ivec2(0)))||any(greaterThan(q,mx))) continue;
    uvec4 n=texelFetch(uState,q,0); float wn=uintBitsToFloat(n.a); bool diag=(i&1)==1; float L=diag?1.41421:1.;
    float s=(w-wn)/L, g=s*(.7+.2*float((rnd>>uint(2*i))&3u));                      // uneven ground: no grid-straight rivers
    if(uint(i)==(c.b&15u)) g*=1.25;                                               // a river keeps its bed
    if(s>0.&&g>best){best=g;dir=uint(i);wr=wn;dr=L;}
    lo=min(lo,wn+.004*L); sum+=(uintBitsToFloat(n.r)-h)*(diag?.05:.2); if((n.b&15u)==uint((i+4)&7)) A+=uintBitsToFloat(n.g);
  }
  if((c.b&1024u)!=0u){ o=uvec4(0u,floatBitsToUint(1.),c.b,0u); return; }
  vec2 d=vec2(p)-uFinger.xy; float near=dot(d,d)/(uFinger.z*uFinger.z), push=uFinger.w*exp(-near), lift=float((c.b>>11)&4095u)*.001+push;
  if(near<.05) A+=45.*min(uFinger.w,1.);                                            // and a spring opens at the summit
  float rock=float((c.b>>4)&63u)/63., e=uK*(.45+1.1*rock)*pow(min(A,2e5),uM)*uDt/dr;
  float n=h+uDt*lift; if(w>h+.3) n+=min(.1*(w-h),.12);                             // still water drops its silt
  else if(dir<8u) n=(n+e*min(wr,n))/(1.+e);
  n=max(n+uDiff*sum,.001);
  float fresh=float(c.b>>23); fresh=max(fresh*.9965-.12,min(511.,push*420.));
  o=uvec4(floatBitsToUint(n),floatBitsToUint(A),(c.b&0x7ffff0u)|dir|(uint(fresh+hash(vec2(p)+h)*.99)<<23),floatBitsToUint(max(n,min(lo,w+.9))));
}`;

// Draws the land at one texel per cell. The page then shows it with hard pixels.
export const SHOW = HEAD + `
uniform usampler2D uState; uniform vec2 uSize; uniform vec3 uPal[7]; uniform vec4 uTone; uniform vec3 uRiver,uSun; uniform float uNight,uSea,uT,uCell; out vec4 o;
ivec2 mx; uvec4 S(ivec2 p){return texelFetch(uState,clamp(p,ivec2(0),mx),0);} float H(ivec2 p){return uintBitsToFloat(S(p).a);}
float b8(ivec2 p){p&=7;int x=p.x,y=p.y,q=x^y;int v=((q&1)<<5)|((y&1)<<4)|((q&2)<<2)|((y&2)<<1)|((q&4)>>1)|((y&4)>>2);return (float(v)+.5)/64.;}
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy); mx=ivec2(uSize)-1; uvec4 s=S(c); float land=uintBitsToFloat(s.r),h=uintBitsToFloat(s.a),A=uintBitsToFloat(s.g),k=b8(c); int id=0; bool isSea=(s.b&1024u)!=0u;
  if(isSea||h<uSea*(.8+.5*noise(vec2(c)/7.))){                                      // lines of surf hug the coast, like on an old chart
    float q=isSea?float((s.b>>11)&4095u)/16.:99.; if(uSea<.02&&uNight<.5&&((q>3.&&q<4.9)||(q>9.&&q<10.9&&((c.x+c.y)&1)==0))) id=5;
    o=vec4(uPal[id],1.); return; }
  float a=H(c+ivec2(-1,1)),b=H(c+ivec2(0,1)),d=H(c+ivec2(1,1)),e=H(c+ivec2(-1,0)),f=H(c+ivec2(1,0)),g=H(c+ivec2(-1,-1)),i=H(c+ivec2(0,-1)),j=H(c+ivec2(1,-1));
  vec2 G=vec2(d+2.*f+j-a-2.*e-g,a+2.*b+d-g-2.*i-j)*.125*uTone.x; vec3 n=normalize(vec3(-G,1.)), L=normalize(uSun); float l=dot(n,L), sh=1.;
  vec2 dl=uSun.xy/max(length(uSun.xy),1e-3); float climb=uSun.z/max(length(uSun.xy),.05); for(int t=1;t<18;t++){ float r=float(t)*1.5+float(t*t)*.12; if((H(ivec2(vec2(c)+.5+dl*r))-h)*uTone.x>r*climb*uTone.w){sh=0.;break;} }
  float big=0.; for(int t=0;t<8;t+=2) big=max(big,uintBitsToFloat(S(c+N8[t]).g));
  float hot=float(s.b>>23)/511.; bool lake=h>land+.6, river=A>uRiver.x||big>uRiver.y;
  if(uNight<.5){
    float tone=clamp((l-uTone.y)/uTone.z,0.,1.); tone=mix(tone*.5,tone,sh); float v=(1.-tone)*3.; int q=int(floor(v)); id=q+(fract(v)>k?1:0);
    if(hot*1.6>k&&id<3) id=6; if(river||lake) id=4;
  } else {
    // night: the rivers are lava, and the lava is the only lamp, apart from a cold moon on the ridges
    ivec2 w=c; float steps=40., z=h; for(int t=0;t<16;t++){ uvec4 m=S(w); if(uintBitsToFloat(m.g)>uRiver.x){steps=float(t);z=uintBitsToFloat(m.a);break;} uint r=m.b&15u; if(r>7u) break; w+=N8[r]; }
    float glow=steps<40.?exp(-steps*.2)*(1.05-.45*clamp((h-z)*.06,0.,1.)):0.;
    float flow=clamp(log2(A/uRiver.x)/5.,0.,1.);
    if(lake||A>uRiver.y) id=3; else if(big>uRiver.y) id=2; else if(river) id=flow>.16*k+.06?2:1; else { id=glow>.84+.2*k?2:glow>k*.92+.03?1:(l-.7)*3.2*sh>k?4:0; }
    float melt=hot*(.35+1.1*max(l,0.))*3.; int m=int(floor(melt+1.-k)); if(hot>.04&&m>id%4) id=min(m,3);   // fresh rock is molten: white, orange, red, and then it is just rock
  }
  o=vec4(uPal[id],1.);
}`;
export const PAGE = `#version 300 es
precision highp float; uniform sampler2D uPic; uniform float uK2; out vec4 o; void main(){ o=texelFetch(uPic,ivec2(gl_FragCoord.xy/uK2),0); }`;
