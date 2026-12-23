// Living skies for the film. createSky(canvas) -> { render(t, o), resize(w, h, dpr), dispose() } or null without WebGL2.
// render is pure in t. o = { scene: 'run'|'title'|'river'|'ink', wind, horizon, sun: {x, y, r} in CSS px }.
// Everything is sized from the canvas height, so the caller's layout scale k is accepted and not needed.
// wind scales t, so keep it constant within a shot; to ramp it, hold wind at 1 and ramp the clock passed as t.
//
// Pass 1 paints every billow (an instanced quad with its own birth, growth and death) back to front into a
// field: light, distance, coverage. Pass 2 cuts that field into hard tones at full resolution.

const HEAD = `#version 300 es
precision highp float; precision highp sampler3D;
`;
const QUAD_VS = HEAD + `void main(){ gl_Position = vec4(vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1., 0, 1); }`;

// One slice of a tiling 3D noise: r, g, b = inverted Worley billows at 3 sizes, a = smooth value noise.
const NOISE_FS = HEAD + `
uniform float uZ; out vec4 o;
vec3 h3(vec3 p){ uvec3 q = uvec3(ivec3(p)+1024)*uvec3(1597334673u,3812015801u,2798796415u);
  uint n = (q.x^q.y^q.z)*1597334673u; return vec3(n, n*16807u, n*48271u)/4294967295.; }
float billow(vec3 p, vec3 per){ vec3 i=floor(p), f=p-i; float d=9.;
  for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec3 g=vec3(x,y,z);
    vec3 r=g+h3(mod(i+g,per))-f; d=min(d,dot(r,r)); }
  return 1.-min(d,1.); }
float value(vec3 p, vec3 per){ vec3 i=floor(p), f=p-i; f=f*f*f*(f*(f*6.-15.)+10.); float s=0.;
  for(int k=0;k<8;k++){ vec3 g=vec3(k&1,(k>>1)&1,k>>2); vec3 w=mix(1.-f,f,g); s+=h3(mod(i+g,per)+7.).x*w.x*w.y*w.z; }
  return s; }
void main(){ vec3 p=vec3(gl_FragCoord.xy/128., uZ);
  o=vec4(billow(p*4.,vec3(4)), billow(p*8.+3.,vec3(8)), billow(p*vec3(16,16,8)+5.,vec3(16,16,8)),
    .5*value(p*4.,vec3(4))+.3*value(p*8.,vec3(8))+.2*value(p*16.,vec3(16))); }`;

const PUFF_VS = HEAD + `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in float d;
uniform vec2 uRes; uniform vec3 uSun; out vec2 q; out vec2 px; flat out vec2 L; flat out vec4 vb; flat out vec4 vc; flat out float vf;
void main(){ q=(vec2(gl_VertexID&1, gl_VertexID>>1)*2.-1.)*1.8; vb=b; vc=c; vec2 s=vec2(uSun.x-a.x,a.y-uSun.y); L=normalize(s/(length(s)+1.)*.75+vec2(0,.6)); vf=d*mix(1.,.16,smoothstep(1.3,2.2,a.z/a.w)); // long rags stay flat, or they read as slabs
  px=a.xy+vec2(q.x,-q.y)*a.zw; gl_Position=vec4(px.x/uRes.x*2.-1., 1.-px.y/uRes.y*2., 0, 1); }`;
// b = seed, light, distance tone, base y.  c = roughness, underside loss, lean, boil clock.
const PUFF_FS = HEAD + `
uniform sampler3D uN; uniform float uUnit; in vec2 q; in vec2 px; flat in vec2 L; flat in vec4 vb; flat in vec4 vc; flat in float vf; out vec4 o;
// height of the billowed ball: x = form for shading, y = the same with fine cauliflower for the outline
vec2 dome(vec2 p){ vec3 u=vec3(p*.19+vec2(vb.x*.37,vb.x*.71), vc.w+vb.x*.13);
  vec4 n=textureLod(uN,u,0.); float d=1.-length(p)+vc.x*(n.x*.95+n.y*.26-.71), m=textureLod(uN,vec3(p*.31+vb.x,u.z*1.4),0.).z;
  return vec2(d,d+vc.x*(.16*(n.y-.57)+.24*(m-.6))-4.*max(max(abs(q.x),abs(q.y))-1.6,0.)); }
void main(){ vec2 p=q; p.x+=vc.z*p.y; if(length(p)>1.+.7*vc.x) discard; // beyond the tallest billow
  vec2 g=dome(p); float e=g.y; if(e<=0.) discard;
  float a1=clamp(g.x,0.,1.), a2=clamp(dome(p+L*.13).x,0.,1.);
  float h=sqrt(a1*(2.-a1)), h2=sqrt(a2*(2.-a2));
  float lit=vb.y+vf*(.22*dot(p,L)+clamp((h-h2)*.75,-.24,.34));
  float w=fwidth(e)*1.2;
  float under=smoothstep(-1.05,-1.05+1.2*vc.y+.01,p.y+.25*e);
  float streak=textureLod(uN,vec3(px.x/uUnit*.35+vb.x*.01,px.y/uUnit*2.6,vc.w*.5),0.).w;
  float base=smoothstep(-.012,.05,(vb.w-px.y)/uUnit+(streak-.5)*.10);
  float al=smoothstep(0.,w,e)*under*base;
  o=vec4(clamp(lit,0.,1.),vb.z,0.,1.)*al; }`;

const COMMON = HEAD + `
uniform sampler2D uF; uniform sampler3D uN; uniform vec2 uRes; uniform float uDpr,uT,uW,uHz; uniform vec3 uSun; out vec4 o;
vec3 hex(int h){ return vec3((h>>16)&255,(h>>8)&255,h&255)/255.; }
float hash(vec2 p){ uvec2 q=uvec2(ivec2(p)+4096)*uvec2(1597334673u,3812015801u); return float((q.x^q.y)*1597334673u)/4294967295.; }
vec4 N(vec2 p,float z){ return textureLod(uN,vec3(p,z),0.); }
float cut(float v){ return clamp(v/max(fwidth(v),1e-4)+.5,0.,1.); }
// field lookup with a little brush wobble; returns light, tone, coverage
vec3 field(vec2 p,float lod){ vec4 f=textureLod(uF,vec2(p.x/uRes.x,1.-p.y/uRes.y),lod); return vec3(f.rg/max(f.a,.004),f.a); }
float brush(vec2 u){ return N(u*vec2(.45,3.1),.3).w*.6+N(u*vec2(1.1,11.),.7).w*.4; }
float grain(vec2 p){ return hash(floor(p*min(uDpr,1.5)))-.5; }
// Aged washi, fixed to the screen: grain, long curled fibres, uneven ink, a tide line of old water, a few foxing spots.
vec3 paper(vec3 c,vec2 p,float amt){ vec2 u=p/uRes.y; float f=N(u*3.,.1).z-.5;
  vec4 a=N(u*vec2(1.1,1.7)+.3,.62), b=N(mat2(.6,.8,-.8,.6)*u*vec2(2.1,1.3)+.1,.31), w=N(u*.21+.12,.77);
  float fib=max(smoothstep(.0045,.001,abs(a.w-.5))*smoothstep(.70,.80,b.x),smoothstep(.004,.001,abs(b.w-.47))*smoothstep(.72,.82,a.x));
  float tide=(w.w-.57)*60., ring=exp(-abs(tide)*(tide>0.?.35:2.2)), fox=smoothstep(.93,.99,N(u*1.7+.41,.13).y)*smoothstep(.52,.62,w.w);
  c*=1.+amt*(grain(p)*.55+f*.22)+(N(u*vec2(.5,1.7)+.7,.5).w-.5)*.10;
  c=mix(c,c*vec3(.93,.90,.84),clamp(ring*.45+fox*.9,0.,1.)); return mix(c,vec3(1,.99,.95),fib*.10); }
// Two printing plates a hair out of register: bare paper on one side of a cloud, doubled ink on the other.
vec3 press(vec3 c,vec3 k,float a,float a0,vec3 bare){ return mix(mix(c,bare,a0*(1.-a)*.55),k*mix(.84,1.,a0),a); }
vec2 slip(){ return vec2(1.9,-1.5)*uRes.y/850.; }
// One gold-mended crack in unit-sun coordinates; a slow gleam runs along it now and then.
uniform vec3 uK[18];
vec3 crack(vec3 c,vec2 s,float r){ if(dot(s,s)>1.) return c; float d=9.,at=0.; s+=(vec2(N(s*.45,.4).w,N(s*.45+.5,.6).w)-.5)*.26+(vec2(N(s*1.9,.1).w,N(s*1.9+.5,.1).w)-.5)*.035;
  for(int i=0;i<17;i++){ if(uK[i+1].z<=uK[i].z) continue; vec2 e=uK[i+1].xy-uK[i].xy, q=s-uK[i].xy; float h=clamp(dot(q,e)/dot(e,e),0.,1.), l=length(q-e*h); if(l<d){ d=l; at=mix(uK[i].z,uK[i+1].z,h); } }
  float w=max(1.5,r*.0058)*(.55+.9*N(vec2(at*1.7,.3),.2).w)*(1.-.6*at), px=d*r;
  float g=exp(-pow((at-fract(uT/7.)*2.2+.4)/.09,2.));
  c=mix(c,hex(0x8f5f1c),clamp(w+1.2-px,0.,1.)*.45); c=mix(c,mix(hex(0xe8b84a),hex(0xfffbe6),g),clamp(w+.4-px,0.,1.));
  return c+hex(0xe8b84a)*g*.12*exp(-px/(r*.03)); }
`;

const SCENES = {
  run: `
float cirrus(vec2 u,float v,float s){ u.y+=u.x*.10+(N(u*.35+s,uT*.012).w-.5)*.16;
  float t=uT*uW*v, body=N(vec2(u.x*.24+t*.24,u.y*1.1+s),uT*.03+s).w, fil=N(vec2(u.x*.22+t*.22,u.y*5.+s),.4).w, hair=N(vec2(u.x*.30+t*.30,u.y*17.+s),.8).w;
  return body*.70+fil*.30+hair*.34-.80; }
void main(){ vec2 p=vec2(gl_FragCoord.x/uDpr,uRes.y-gl_FragCoord.y/uDpr), u=p/uRes.y; float x=p.x/uRes.x, y=p.y/uRes.y/uHz;
  float br=brush(u), right=smoothstep(.48,.80,x);
  float g=y*1.02-.34*x+.16+(br-.5)*.34;
  vec3 c=hex(0x8c4a4c);
  c=mix(c,hex(0xab5f4f),cut(g-.30)); c=mix(c,hex(0xcb7d55),cut(g-.52)); c=mix(c,hex(0xe8a767),cut(g-.82)); c=mix(c,hex(0xf9d79b),cut(g-1.06));
  float ci=cirrus(u,.26,.23), cj=cirrus(u*1.35+3.,.38,.5)-.012, hi=1.-smoothstep(.45,.9,y);
  c=mix(c,mix(c,hex(0xf9d79b),.55),cut(ci+hi*.06-.06)); c=mix(c,mix(c,hex(0xfdecc8),mix(.8,.3,right)),cut(max(ci-.045,cj-.05)+hi*.06-.06));
  float bc=brush(u+vec2(uT*uW*.115,0)); vec3 f=field(p,0.); float a=cut(f.z-.5-(bc-.5)*.7), l=f.x+(bc-.5)*.05-right*.10, far=f.y;
  vec3 k=hex(0xa75b46);
  k=mix(k,hex(0xd39160),cut(l-.20)); k=mix(k,hex(0xecbe85),cut(l-.36)); k=mix(k,hex(0xf8deb1),cut(l-.52)); k=mix(k,hex(0xfdecc8),cut(l-.68));
  k=mix(k,hex(0xe3ae78),max(far*.72,.5*smoothstep(.80,1.04,y))); // aerial haze
  k=mix(k,mix(k,hex(0xd18d5d),.35)*hex(0xe5b27b),right*.8);
  float a0=cut(field(p+slip(),0.).z-.5-(bc-.5)*.7);
  o=vec4(paper(press(c,k,a,a0,hex(0xf8deb1)),p,.08),1); }`,
  title: `
uniform vec4 uC[12];
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float bands(vec2 p){ float d=1e4; for(int b=0;b<2;b++){ if(abs(p.y-uC[b*6].y)>uC[b*6].w*9.) continue; float e=1e4;
    for(int i=0;i<6;i++){ vec4 c=uC[b*6+i]; vec2 q=p-c.xy; q.x-=clamp(q.x,-c.z,c.z); e=smin(e,length(q)-c.w,c.w*1.5); } d=min(d,e); } return d; }
void main(){ vec2 p=vec2(gl_FragCoord.x/uDpr,uRes.y-gl_FragCoord.y/uDpr), u=p/uRes.y; float y=p.y/uRes.y;
  float br=brush(u); vec3 c=hex(0xf5e1a9);
  float g=y*.62+(N(u*vec2(.22,.5)+vec2(uT*uW*.012,0),uT*.02).w-.5)*1.1+(br-.5)*.42;
  c=mix(c,hex(0xf1d592),cut(g-.36)); c=mix(c,hex(0xecc77c),cut(g-.56));
  float bc=brush(u+vec2(uT*uW*.05,0)); vec3 f=field(p,0.); float a=cut(f.z-.5-(bc-.5)*.8), l=f.x+(bc-.5)*.06;
  vec3 k=hex(0xd99a4a); k=mix(k,hex(0xe4b263),cut(l-.34)); k=mix(k,hex(0xf0d08a),cut(l-.52)); k=mix(k,hex(0xfaeabd),cut(l-.68));
  c=mix(c,mix(k,c,.62),a);
  vec2 s=p-uSun.xy; float an=atan(s.y,s.x);
  float rim=(N(vec2(an*.95493,.2),uT*.10).x-.5)*.014+(N(vec2(an*2.86479,.6),uT*.16).y-.5)*.006+(br-.5)*.012;
  float d=length(s)/uSun.z-1.-rim, in_=cut(-d);
  float m=N(s/uSun.z*vec2(.18,.30)+vec2(uT*uW*.015,0),uT*.03).w+(br-.5)*.45;
  vec3 r=hex(0xe04a22); r=mix(r,hex(0xcf3a1a),cut(m-.52)); r=mix(r,hex(0xb82e14),cut(m-.66)); r=mix(r,hex(0xee6a34),cut(.36-m));
  c=mix(c,crack(r,s/uSun.z,uSun.z),in_);
  float q=bands(p+vec2((br-.5)*26.,(N(u*1.3,uT*.05).w-.5)*10.))+(br-.5)*7.;
  float qa=clamp(.5-q*uDpr,0.,1.); c=mix(c,mix(hex(0xe6bb70),hex(0x1d0d08),in_),qa);
  c=mix(c,mix(hex(0xe0b062),hex(0x4a1a0e),in_),qa*cut(N(vec2(u.x*.5+uT*uW*.02,u.y*9.),.2).w-.66));
  o=vec4(paper(c,p,.10),1); }`,
  river: `
vec3 sky(vec2 p,float soft){ vec2 u=p/uRes.y; float y=p.y/uRes.y/uHz, br=brush(u);
  float g=y+(br-.5)*.36*soft-.12*abs(p.x-uSun.x)/uRes.y;
  vec3 c=hex(0xb98a4c); c=mix(c,hex(0xcfa05c),cut(g-.22)); c=mix(c,hex(0xe0b872),cut(g-.48)); c=mix(c,hex(0xecce8f),cut(g-.76));
  vec2 s=p-uSun.xy; float d=length(s)/uSun.z-1.-(br-.5)*.02;
  c=mix(c,hex(0xefd79c),cut(-d+.22+(br-.5)*.2)*.6); c=mix(c,crack(hex(0xfbf0cf),s/uSun.z,uSun.z),cut(-d));
  float bc=brush(u+vec2(uT*uW*.09,0)); vec3 f=field(p,0.); float a=cut(f.z-.5-(bc-.5)*.8*soft), l=f.x+(bc-.5)*.05*soft;
  vec3 k=hex(0x6d4a2a); k=mix(k,hex(0x946839),cut(l-.30)); k=mix(k,hex(0xbd8d50),cut(l-.46)); k=mix(k,hex(0xe3bf7e),cut(l-.62)); k=mix(k,hex(0xf8e6b8),cut(l-.76));
  k=mix(k,hex(0xdcb471),max(f.y*.75,.45*smoothstep(.78,1.02,y)));
  return soft>0.?press(c,k,a,cut(field(p+slip(),0.).z-.5-(bc-.5)*.8),hex(0xf5e6bd)):mix(c,k,a); }
void main(){ vec2 p=vec2(gl_FragCoord.x/uDpr,uRes.y-gl_FragCoord.y/uDpr), u=p/uRes.y; float hy=uHz*uRes.y; vec3 c;
  if(p.y<hy) c=sky(p,1.);
  else { float d=(p.y-hy)/(uRes.y-hy), z=1./(d+.07); vec2 w=vec2((u.x-.5*uRes.x/uRes.y)*z,z*1.9);
    float t=uT*(.6+.4*uW);
    vec2 a1=vec2(w.x*.16+t*.06,w.y*.75-t*.03), a2=vec2(w.x*.42+t*.12,w.y*2.1+t*.05);
    float n1=texture(uN,vec3(a1,uT*.05)).w, n2=texture(uN,vec3(a2,uT*.09)).w, n3=texture(uN,vec3(w.x*.95+t*.22,w.y*5.,uT*.13)).w;
    float s=(n1-.5)*.75+(n2-.5)*1.+(n3-.5)*.7;
    vec2 m=vec2(p.x+(n2+n3-1.)*uRes.y*.16*(.2+d),hy-(p.y-hy)*.95-s*uRes.y*(.10+.38*d));
    m.y=clamp(m.y,2.,hy-2.); c=mix(sky(m,0.),hex(0xc08a48),.30)*hex(0xe6d2ae);
    c=mix(c,hex(0x8d6438),cut(s-.16-.10*d)*.75); c=mix(c,hex(0x4f341d),cut(s-.27-.08*d)*.8);
    float bank=cut(.030+(n1-.5)*.05+(n3-.5)*.05-d); c=mix(c,hex(0x6d4a2a),bank);
    float path=exp(-pow((p.x-uSun.x)/(uSun.z*(.55+1.1*d)),2.)), gl=-s-.35+.31*path-.08*d;
    c=mix(c,hex(0xfdf1cd),cut(gl)*(1.-bank)); }
  o=vec4(paper(c,p,.10),1); }`,
  ink: `
void main(){ vec2 p=vec2(gl_FragCoord.x/uDpr,uRes.y-gl_FragCoord.y/uDpr), u=p/uRes.y; float br=brush(u);
  float g=p.y/uRes.y*.5+(N(u*vec2(.3,1.5)+vec2(uT*uW*.05,0),uT*.03).w-.5)*.8+(br-.5)*.4;
  vec3 c=hex(0xf4f2ec); c=mix(c,hex(0xe9e6de),cut(g-.36)); c=mix(c,hex(0xdedbd3),cut(g-.56));
  float d=length(p-uSun.xy)/uSun.z-1.-(br-.5)*.03; vec3 r=mix(hex(0xd8361c),hex(0xbd2c15),cut(br-.6));
  c=mix(c,r,cut(-d));
  float cell=uRes.y/92.; mat2 R=mat2(.866,.5,-.5,.866); vec2 h=R*p/cell, i=floor(h)+.5; vec2 q=i*cell*R;
  float den=field(q,4.6).z; float rad=.68*sqrt(clamp(den*1.1-.06,0.,1.));
  c=mix(c,hex(0x1b1a18),cut(rad-length(h-i))*step(.05,rad));
  float bc=brush(u+vec2(uT*uW*.13,0)); vec3 f=field(p,0.); float a=cut(f.z-.5-(bc-.5)*1.7)*step(.02,f.z), l=f.x+(bc-.5)*.06;
  vec3 k=hex(0x12110f); k=mix(k,hex(0x35322e),cut(l-.50)); k=mix(k,hex(0x8b8880),cut(l-.66)); k=mix(k,hex(0xf0ede6),cut(l-.74));
  // flying white: the dry brush leaves bare paper in the darkest strokes
  vec2 fw=u+vec2(uT*uW*.13,0); float dry=N(fw*vec2(.35,6.),.2).w*.55+N(fw*vec2(1.1,23.),.6).w*.45;
  a*=1.-cut(dry-.545-.5*smoothstep(.16,.40,l));
  c=mix(c,k,a); o=vec4(paper(c,p,.08),1); }`,
};

const fr = v => v - Math.floor(v), mix = (a, b, t) => a + (b - a) * t;
const rnd = n => { let h = Math.imul(Math.round(n * 1000) ^ 0x9e3779b9, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const FLOATS = 13, MAX = 2400;

// Every painter below pushes billows in draw order. Order never depends on t, so nothing can pop forward.
function painter(buf, W, keep) {
  let n = 0;
  const puff = (x, y, rx, ry, seed, light, tone, base, rough, under, lean, clock, shade = 1) => {
    if (keep) { const d = Math.min(1, Math.max(0, (Math.hypot(x - keep.x, y - keep.y) / keep.r - .95) / 1.6)), z = d * d * (3 - 2 * d); rx *= z; ry *= z; } // billows shrink as they near the sun
    if (n >= MAX || rx < 1 || ry < 1 || x + rx * 1.8 < 0 || x - rx * 1.8 > W) return;
    buf.set([x, y, rx, ry, seed, light, tone, base, rough, under, lean, clock, shade], n++ * FLOATS);
  };
  // One crown lobe: the big form plus small billows that are born inside it, swell outward and are swallowed again.
  function lobe(x, y, r, s, c, light, under, kids, shade) {
    const br = 1 + .10 * Math.sin(c.t * (.8 + .5 * rnd(s)) + s), R = r * br;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = pass; i < kids; i += 2) {
        const T = mix(5, 9.5, rnd(s + i * 1.7)), ph = c.t / T + rnd(s + i * 2.3), g = Math.floor(ph), f = ph - g, e = s + i * 3.1 + g * 7.7;
        const an = mix(-.25, 3.35, fr(i / kids + rnd(e) * .35)), size = Math.pow(Math.sin(Math.PI * f), .7) * mix(.24, .5, rnd(e + 1)) * R;
        const out = mix(.45, pass ? .62 : .98, f) * R;
        puff(x + (Math.cos(an) * out - c.lean * r * f * .4) * c.wide, y - Math.sin(an) * out * .92, size * 1.08 * c.wide, size, e, light + (.05 * Math.sin(an) - .06 * Math.cos(an)) * shade, c.tone, c.base, .95, pass ? .9 : .5, 0, c.z, shade);
      }
      if (!pass) puff(x, y, R * 1.06 * c.wide, R, s, light, c.tone, c.base, .85, under, c.lean * .25, c.z, shade);
    }
  }
  // A towering cumulus: columns of lobes, tallest at the back, on a flat streaked base.
  function cumulus(x, base, w, h, s, t, tone, o = {}) {
    const c = { t, tone, base: o.open ? 1e5 : base, lean: o.lean ?? .22, wide: o.wide ?? 1, z: t * (o.boil ?? .045) }, L = o.light ?? .5, kids = o.kids ?? 9;
    const cols = [[mix(-.08, .12, rnd(s)), 1, .30], [mix(-.46, -.32, rnd(s + 1)), mix(.55, .74, rnd(s + 2)), .30], [mix(.36, .6, rnd(s + 3)), mix(.34, .6, rnd(s + 4)), .25], [mix(-.95, -.8, rnd(s + 5)), .28, .2], [mix(.78, .95, rnd(s + 6)), .24, .2]];
    cols.forEach(([u, hh, ww], j) => {
      const grow = 1 + .13 * Math.sin(t * .55 + s + j * 2.1), H = h * hh * grow, r0 = w * ww * .62, m = Math.max(2, Math.ceil(H / (r0 * .95)));
      for (let i = 0; i < m; i++) {
        const f = i / (m - 1), up = H * (1 - f), e = s * 3 + j * 11 + i * 5;
        const r = r0 * mix(.72, .92, rnd(e)) * (1 + .75 * f);
        const cx = x + w * u + (rnd(e + 1) - .5) * r * .7 - c.lean * up * up / h * .5 + Math.sin(t * .4 + e) * r * .08;
        // two or three lobes abreast on every level, or a tall column reads as a stack of balls
        const cy = base - Math.max(up - r * .75, r * .1), li = L + (o.grade ?? 1) * (.16 * (1 - f) * hh - .10 * f) - .05 * u, sh = mix(1, o.calm ?? .7, f), n2 = o.small ? 1 : j ? 2 : 3;
        for (let q = 1; q < n2; q++) { const d = (q === 1) === rnd(e + 2) > .5 ? 1 : -1, r2 = r * mix(.55, .82, rnd(e + 3 * q)); lobe(cx + d * r * mix(.6, .95, rnd(e + 4 * q)), cy + r * mix(-.25, .45, rnd(e + 5 * q)), r2, e + 60 * q, c, li - .04 * d, .75, kids - 4, sh); }
        lobe(cx, cy, r, e, c, li, .75, i === 0 ? kids + 2 : kids - 3, sh);
      }
    });
    // rags torn off the crown: pulled out along the wind, thinned, gone, replaced
    for (let i = 0; i < (o.rags ?? 7); i++) {
      const T = mix(3.5, 6, rnd(s + i)), ph = t / T + rnd(s + i * 1.9), g = Math.floor(ph), f = ph - g, e = s + i * 9.1 + g * 3.3, a = Math.pow(Math.sin(Math.PI * f), .8), sz = h * mix(.03, .075, rnd(e)) * a;
      puff(x - w * mix(.05, .5, rnd(e + 1)) - c.lean * h * .3 - f * h * .45, base - h * mix(.45, 1.12, rnd(e + 2)), sz * mix(1.8, 3.4, f), sz, e, L + .14, tone, base, 1.35, .9, .5, c.z * 1.6);
    }
  }
  // Low torn scud close to the lens.
  function scud(x, y, w, h, s, t, tone, light) {
    const m = 9;
    for (let i = 0; i < m; i++) {
      const T = mix(3, 6, rnd(s + i)), ph = t / T + rnd(s + i * 2.7), g = Math.floor(ph), f = ph - g, e = s + i * 4.3 + g * 6.1, a = Math.pow(Math.sin(Math.PI * f), .6), r = h * mix(.35, .8, rnd(e)) * a;
      puff(x + (i / (m - 1) - .5) * w + (rnd(e + 1) - .5) * w * .15 - f * h * .8, y + (rnd(e + 2) - .5) * h * .6, r * mix(1.7, 3, rnd(e + 3)), r, e, light, tone, 1e5, 1.55, .8, .35, t * .09);
    }
  }
  // An endless belt: cloud j enters on the right once, with its own seed, and never comes back.
  function belt(W, gap, travel, margin, fn) {
    for (let j = Math.floor((travel - margin) / gap); j * gap - travel < W + margin; j++) fn(j * gap - travel, j);
  }
  return { puff, cumulus, scud, belt, get n() { return n; } };
}

// One big cloud at a time carries each shot; the rest is a low, hazy far bank and an occasional near rag.
const PAINT = {
  run(p, W, H, t, wind, hz) {
    const base = H * hz, a = t * wind;
    p.belt(W, H * .95, a * H * .035 + H * .4, H * .5, (x, j) => p.cumulus(x + rnd(j) * H * .3, base + H * .02, H * mix(.26, .4, rnd(j + .3)), H * mix(.12, .22, rnd(j + .7)), j * 13 + 900, t, 1, { kids: 5, rags: 0, light: .52, small: true, calm: .4 }));
    p.belt(W, H * 2.05, a * H * .115 + H * .25, H * .95, (x, j) => p.cumulus(x + rnd(j + .1) * H * .15, base + H * .015, H * mix(.54, .62, rnd(j + .4)), base * mix(.78, .88, rnd(j)), j * 17 + 40, t, 0, { light: .53, kids: 10, rags: 5, grade: 1.5 }));
    p.belt(W, H * 2.9, a * H * .42 + H * .6, H, (x, j) => p.scud(x, H * mix(.08, hz * .55, rnd(j + 5)), H * .85, H * .085, j * 7 + 300, t * 1.3, 0, .34));
  },
  title(p, W, H, t, wind, hz) {
    p.belt(W, H * 1.75, t * wind * H * .05 + H * .35, H * .9, (x, j) => p.cumulus(x, H * hz, H * .5, H * mix(.34, .46, rnd(j)), j * 19 + 70, t * .8, 0, { light: .54, kids: 7, rags: 2, calm: .5 }));
  },
  river(p, W, H, t, wind, hz) {
    const a = t * wind, base = H * hz;
    p.belt(W, H * .85, a * H * .03, H * .5, (x, j) => p.cumulus(x, base, H * .3, H * mix(.09, .17, rnd(j)), j * 13 + 500, t, .9, { kids: 5, rags: 0, light: .5, small: true, calm: .4 }));
    p.belt(W, H * 1.7, a * H * .09 + H * 1.05, H * .9, (x, j) => p.cumulus(x, base * mix(.88, .97, rnd(j)), H * .54, base * mix(.6, .78, rnd(j + 2)), j * 23 + 11, t, 0, { light: .50, calm: .6, rags: 5, grade: 1.2 }));
    p.belt(W, H * 2.1, a * H * .24, H * .8, (x, j) => p.scud(x, H * mix(.06, hz * .4, rnd(j + 5)), H * .7, H * .045, j * 7 + 90, t, .1, .42));
  },
  ink(p, W, H, t, wind, hz) {
    const a = t * wind;
    p.belt(W, H * 2.1, a * H * .13 + H * .9, H, (x, j) => p.cumulus(x, H * hz, H * .5, H * mix(.27, .35, rnd(j)), j * 29 + 5, t * 1.2, 0, { light: .40, lean: .4, rags: 8, wide: 1.2, calm: .8, grade: .9, open: true }));
    p.belt(W, H * 1.9, a * H * .34, H * .8, (x, j) => p.scud(x, H * mix(.07, .3, rnd(j + 8)), H * .8, H * .042, j * 7 + 600, t * 1.3, 0, .42));
  },
};

// Two dark bars drift across the title sun: round-ended strokes that slide past each other, gather and dissolve.
function titleBands(out, sun, H, t, wind) {
  for (let b = 0; b < 2; b++) {
    const span = 2 * sun.r + H * .75, f = t * wind * H * .055 / span + .42 + b * .5, g = Math.floor(f), s = b * 31 + g * 57, q = f - g;
    const x = sun.x + (.5 - q) * span, y = sun.y + sun.r * ((b ? .36 : -.42) + (rnd(s + 1) - .5) * .16), th = H * mix(.019, .027, rnd(s)) * Math.min(1, 7 * q, 7 * (1 - q));
    for (let i = 0; i < 6; i++) {
      const w = t * mix(.35, .7, rnd(s + i + 2)) + s + i * 1.9;
      out.set([x + ((i / 5 - .5) * .42 + .07 * Math.sin(w)) * H, y + [.5, -.35, .55, -.75, .7, -.1][i] * th, H * mix(.03, .13, rnd(s + i + 9)) * (1 + .4 * Math.sin(w * .8 + 2)), th * [.5, 1, 1.2, 1.1, .85, .45][i] * (.85 + .3 * rnd(s + i + 20) + .2 * Math.sin(w * 1.1)) + .01], (b * 6 + i) * 4);
    }
  }
}

// x, y (unit sun, y down) and distance along the crack; the last five points are its one fork.
const CRACK = new Float32Array([-.70, -.72, 0, -.55, -.56, .1, -.58, -.42, .17, -.40, -.27, .28, -.36, -.12, .36, -.20, -.05, .44, -.21, .10, .52, -.05, .22, .62, -.07, .33, .68, .07, .46, .78, .05, .60, .85, .18, .74, .94, .19, .90, 1,
  -.20, -.05, .44, -.02, -.10, .55, .07, -.02, .62, .22, -.06, .72, .30, .01, .8]);

export function createSky(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const buf = new Float32Array(MAX * FLOATS), caps = new Float32Array(12 * 4);
  let W = 0, H = 0, dpr = 1, fw = 0, fh = 0, last = null, lost = false, G = null;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); p['s' + type] = s; }
    gl.linkProgram(p);
    return p;
  }
  function uniforms(p) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('sky.js shader: ' + gl.getProgramInfoLog(p) + gl.getShaderInfoLog(p['s' + gl.VERTEX_SHADER]) + gl.getShaderInfoLog(p['s' + gl.FRAGMENT_SHADER]));
    const u = { p };
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    return u;
  }
  function init() {
    const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    const fmt = half ? [gl.RGBA16F, gl.HALF_FLOAT] : [gl.RGBA8, gl.UNSIGNED_BYTE];
    const raw = { noise: program(QUAD_VS, NOISE_FS), puff: program(PUFF_VS, PUFF_FS) };
    for (const s in SCENES) raw[s] = program(QUAD_VS, COMMON + SCENES[s]);
    G = { fmt, prog: {} };
    for (const s in raw) G.prog[s] = uniforms(raw[s]);
    G.fbo = gl.createFramebuffer();
    G.noise = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, G.noise);
    gl.texStorage3D(gl.TEXTURE_3D, 8, fmt[0], 128, 128, 64);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.disable(gl.BLEND);
    gl.useProgram(G.prog.noise.p); gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo); gl.viewport(0, 0, 128, 128);
    for (let z = 0; z < 64; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, G.noise, 0, z); gl.uniform1f(G.prog.noise.uZ, z / 64); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.generateMipmap(gl.TEXTURE_3D);
    G.empty = gl.createVertexArray();
    G.vao = gl.createVertexArray(); gl.bindVertexArray(G.vao);
    G.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, G.vbo); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, i < 3 ? 4 : 1, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    G.field = null;
  }
  function target() {
    const s = Math.min(1, 1440 / (W * dpr)), w = Math.max(1, Math.round(W * dpr * s)), h = Math.max(1, Math.round(H * dpr * s));
    if (G.field && w === fw && h === fh) return;
    if (G.field) gl.deleteTexture(G.field);
    fw = w; fh = h; G.field = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, G.field);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, G.fmt[0], w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function resize(w, h, d = 1) {
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d;
    canvas.width = Math.max(1, Math.round(w * d)); canvas.height = Math.max(1, Math.round(h * d));
    if (last && !lost) render(...last); // setting canvas.width blanks it, and a paused film has no next frame
  }
  function render(t, o = {}) {
    last = [t, o];
    if (lost || !W) return;
    const scene = SCENES[o.scene] ? o.scene : 'run', wind = o.wind ?? 1, hz = o.horizon ?? (scene === 'river' ? .52 : scene === 'run' ? .66 : scene === 'ink' ? .45 : .86);
    const sun = o.sun ?? (scene === 'run' ? { x: -W * .1, y: -H * .5, r: 1 } : { x: W * .7, y: H * .4, r: H * .3 }), u = G.prog[scene];
    target();
    const p = painter(buf, W, scene === 'ink' || scene === 'river' ? sun : null);
    PAINT[scene](p, W, H, t, wind, hz);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, G.noise);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, G.field, 0);
    gl.viewport(0, 0, fw, fh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(G.prog.puff.p); gl.uniform1i(G.prog.puff.uN, 0); gl.uniform2f(G.prog.puff.uRes, W, H); gl.uniform1f(G.prog.puff.uUnit, H); gl.uniform3f(G.prog.puff.uSun, sun.x, sun.y, sun.r);
    gl.bindVertexArray(G.vao); gl.bindBuffer(gl.ARRAY_BUFFER, G.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf, 0, p.n * FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, p.n);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, G.field);
    if (scene === 'ink') gl.generateMipmap(gl.TEXTURE_2D);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(u.p); gl.bindVertexArray(G.empty);
    gl.uniform1i(u.uN, 0); gl.uniform1i(u.uF, 1); gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uT, t); gl.uniform1f(u.uW, wind); gl.uniform1f(u.uHz, hz); gl.uniform3f(u.uSun, sun.x, sun.y, sun.r);
    if (u.uC) { titleBands(caps, sun, H, t, wind); gl.uniform4fv(u.uC, caps); }
    if (u.uK) gl.uniform3fv(u.uK, CRACK);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // Draw every scene once so no shader is first used at a cut.
  function warm() { for (const scene in SCENES) render(0, { scene }); }
  const onLost = e => { e.preventDefault(); lost = true; };
  const onBack = () => { lost = false; const keep = last; init(); warm(); if (keep) render(...keep); };
  canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onBack);
  init(); resize(canvas.clientWidth || 1440, canvas.clientHeight || 850, 1); warm(); last = null;
  return {
    render, resize,
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onBack);
      if (lost) return;
      lost = true;
      for (const s in G.prog) gl.deleteProgram(G.prog[s].p);
      gl.deleteTexture(G.noise); gl.deleteTexture(G.field); gl.deleteFramebuffer(G.fbo); gl.deleteBuffer(G.vbo); gl.deleteVertexArray(G.vao); gl.deleteVertexArray(G.empty);
    },
  };
}
