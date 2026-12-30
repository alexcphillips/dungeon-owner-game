const NOISE = `float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}`;
const CLIP = 'uniform vec4 cam;vec4 clip(vec2 w){vec2 n=(w-cam.xy)*cam.zw;return vec4(n.x,-n.y,0,1);}';

/** Paints one chunk of rock: the cave wall behind, the rock in front with an inked lip, and the sky. */
export const ROCK_V = 'in vec2 q;uniform vec4 box;out vec2 p;void main(){p=box.xy+q*box.zw;gl_Position=vec4(q*2.-1.,0,1);}';
export const ROCK_F = `in vec2 p;uniform sampler2D solid;uniform vec2 dim;layout(location=0)out vec4 oc;layout(location=1)out vec4 on;${NOISE}
vec2 T(vec2 a){return texture(solid,a/dim).rg;}
float F(vec2 a){vec2 q=a+(vec2(ns(a*1.5),ns(a*1.5+19.))-.5)*vec2(.55,.38);return (T(q+vec2(.28,0)).r+T(q-vec2(.28,0)).r+T(q+vec2(0,.28)).r+T(q-vec2(0,.28)).r)*.25;}
vec3 stones(vec2 a,float s){a*=s;a+=(vec2(ns(a*.7),ns(a*.7+7.))-.5)*.5;vec2 i=floor(a),f=fract(a);float d1=9.,d2=9.;vec2 r1=vec2(0),id=vec2(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=.5+(vec2(h(i+g),h(i+g+31.7))-.5)*.8,r=g+o-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;r1=r;id=i+g;}else if(d<d2)d2=d;}return vec3(sqrt(d2)-sqrt(d1),h(id+3.1),atan(r1.y,r1.x));}
void main(){float f=F(p),e=.12;vec2 g=vec2(F(p+vec2(e,0))-F(p-vec2(e,0)),F(p+vec2(0,e))-F(p-vec2(0,e)))/(2.*e);float d=(f-.5)/max(.45,length(g));float sky=T(p).g;vec3 c;vec2 n=vec2(0);float z,sp=.06;
 if(d>0.){ // rock, seen from the front
  vec3 s=stones(p,.62);float lip=smoothstep(.95,.1,d);float crack=smoothstep(.02,.10,s.x);c=mix(vec3(.150,.150,.185)*(.86+.28*s.y),vec3(.39,.385,.43)*(.82+.34*s.y),lip);c*=mix(1.,.5+.5*crack,.45+.55*lip);c*=.86+.3*ns(p*2.1);
  vec2 o=g/max(.001,length(g));n=-o*smoothstep(.75,.0,d)*.85-vec2(cos(s.z),sin(s.z))*.22*(1.-crack);float up=smoothstep(.35,.8,o.y);float moss=up*smoothstep(.34,.0,d)*(.45+.55*ns(p*1.3+4.));c=mix(c,vec3(.24,.30,.20),moss*.65);
  float air=max(max(T(p+vec2(0,-1.2)).g,T(p+vec2(-1.,-.6)).g),T(p+vec2(-.9,0)).g);c=mix(c,vec3(.20,.29,.16)*(.8+.5*ns(p*3.)),smoothstep(.2,.7,air)*smoothstep(.55,.0,d)*smoothstep(-.1,.4,o.y+.3));
  c=mix(vec3(.03,.026,.045),c,smoothstep(.035,.085,d));z=.62;}
 else { // the wall at the back
  vec3 s=stones(p+40.,.42);float crack=smoothstep(.005,.065,s.x);float near=smoothstep(.95,.0,-d);c=vec3(.305,.295,.345)*(.80+.32*s.y)*(.55+.45*crack)*(.78+.3*ns(p*1.1+9.)+.16*ns(p*vec2(2.6,3.4)+3.));c*=1.-.5*near*near;n=-vec2(cos(s.z),sin(s.z))*.34*(1.-smoothstep(.0,.28,s.x));z=0.;c=mix(vec3(.03,.026,.045),c,smoothstep(.0,.03,-d));}
 float a=z*.8;if(d<=0.){sky=T(p+vec2((ns(p*vec2(.3,1.3)+5.)-.5)*1.5,0)).g;c*=1.-.8*smoothstep(.12,.42,sky);}
 if(d<=0.&&sky>.4){float y=clamp(p.y/13.,-1.,1.);vec3 k=mix(vec3(.16,.21,.36),vec3(.56,.44,.44),smoothstep(-.2,1.,y));float hill=9.6-2.6*ns(vec2(p.x*.22,3.))-1.2*ns(vec2(p.x*.9,8.));k=mix(k,vec3(.17,.20,.29),smoothstep(-.06,.06,p.y-hill));float pine=11.2-1.7*(1.-2.*abs(fract(p.x*.9)-.5))*(.5+h(vec2(floor(p.x*.9),5.)));k=mix(k,vec3(.085,.11,.15),smoothstep(-.05,.05,p.y-pine));c=mix(c,k,smoothstep(.4,.46,sky));a=1.;n=vec2(0);sp=0.;}
 oc=vec4(c,1);on=vec4(n*.5+.5,sp,a);}`;

export const CHUNK_V = `in vec2 q;uniform vec4 box;${CLIP}out vec2 uv;void main(){uv=q;gl_Position=clip(box.xy+q*box.zw);}`;
export const CHUNK_F = `in vec2 uv;uniform sampler2D tc,tn;layout(location=0)out vec4 oc;layout(location=1)out vec4 on;layout(location=2)out vec4 om;void main(){vec4 n=texture(tn,uv);oc=vec4(texture(tc,uv).rgb,1);on=vec4(n.xy,0,1);om=n.a>.95?vec4(0,0,1,1):vec4(n.z,n.a/.8,0,1);gl_FragDepth=n.a>.4&&n.a<.7?.2:.9;}`;

export const PART_V = `in vec2 q;uniform vec4 box;uniform vec2 ma,mb,mt;${CLIP}out vec2 uv;void main(){uv=q;vec2 p=box.xy+q*box.zw;gl_Position=clip(ma*p.x+mb*p.y+mt);}`;
/** look: depth, brightness, glow, opacity. */
export const PART_F = `in vec2 uv;uniform sampler2D tc,tn;uniform vec2 ma,mb;uniform vec4 look;uniform vec3 tint;layout(location=0)out vec4 oc;layout(location=1)out vec4 on;layout(location=2)out vec4 om;void main(){vec4 c=texture(tc,uv);c.a*=look.w;if(c.a<.01)discard;vec4 n=texture(tn,uv);vec2 d=n.xy*2.-1.;d=normalize(ma)*d.x+normalize(mb)*d.y;oc=vec4(c.rgb*look.y*tint,c.a);on=vec4(d*.5+.5,0,c.a);om=vec4(n.z,look.x,n.w*look.z,c.a);}`;

export const LIGHTS = 8;
export const LIT_V = 'in vec2 q;out vec2 uv;void main(){uv=q;gl_Position=vec4(q*2.-1.,0,1);}';
/** L: x, y, depth, reach in tiles. K: color, and 1 if people cast shadows from it. */
export const LIT_F = `in vec2 uv;uniform sampler2D tc,tn,tm,va,vb;uniform vec4 cam;uniform vec4 L[${LIGHTS}],K[${LIGHTS}];uniform vec3 night;uniform vec2 dim;uniform float gain,time;out vec4 o;${NOISE}
vec2 toUv(vec2 w){vec2 n=(w-cam.xy)*cam.zw;return vec2(n.x,-n.y)*.5+.5;}
void main(){vec2 n=uv*2.-1.;vec2 w=vec2(n.x,-n.y)/cam.zw+cam.xy;vec3 c=texture(tc,uv).rgb,m=texture(tm,uv).rgb;vec2 nn=texture(tn,uv).xy*2.-1.;vec3 N=normalize(vec3(nn,sqrt(max(.04,1.-dot(nn,nn)))));vec3 al=pow(c,vec3(2.2));float z=m.g;vec4 A=texture(va,w/dim),B=texture(vb,w/dim);
 vec3 sum=al*night*(1.-.25*N.y);vec3 fog=vec3(0);
 for(int i=0;i<${LIGHTS};i++){float R=L[i].w;if(R<=0.)continue;vec2 f=L[i].xy-w;float rf=length(f);if(rf>R*2.2)continue;float vis=i<4?A[i]:B[i-4];vec3 d=vec3(f,(L[i].z-z)*2.4);float r=length(d);vec3 l=d/max(r,.001);float at=R*R/(R*R*.12+r*r*1.9)*smoothstep(R*2.2,R*.7,r);if(z>.3&&z<.6)at=min(at,z<.4?.7:1.25);float nl=max(0.,dot(N,l)*.8+.2);nl=mix(nl,z>.4&&z<.6?mix(.22,.95,smoothstep(.34,.54,nl)):.8,z>.4&&z<.6?.6:.22);float sh=0.;
  if(K[i].w>.5&&z<.3){for(int s=0;s<3;s++){vec2 p=w+vec2(float(s)-1.,h(w*7.)-.5)*.07;float q=texture(tm,toUv(p+(L[i].xy-p)*.6)).g;sh+=step(.42,q)*step(q,.56);}sh/=3.;}
  vec3 H=normalize(l+vec3(0,0,1));float sp=pow(max(0.,dot(N,H)),mix(14.,46.,m.r))*m.r*m.r*1.1;vec3 k=K[i].rgb*at*vis*(1.-sh*.8);sum+=k*(al*nl+sp*nl*mix(vec3(.4),al*3.,.5));fog+=K[i].rgb*vis*exp(-rf/(R*.5));}
 sum+=fog*.016*(.6+.4*ns(w*.9+time*.2));sum=mix(sum,al*1.15,m.b);
 sum*=gain;sum=sum*(2.51*sum+.03)/(sum*(2.43*sum+.59)+.14);sum=pow(sum,vec3(1./2.2));float g=dot(sum,vec3(.3,.6,.1));sum=mix(vec3(g),sum,.97);sum*=1.-.13*dot(n,n);o=vec4(sum,1);}`;

export const FX_V = `in vec2 q;uniform vec4 box;${CLIP}out vec2 uv;void main(){uv=q*2.-1.;gl_Position=clip(box.xy+(q*2.-1.)*box.zw);}`;
/** kind 0: a soft glow. 1: a flame. 2: a flat tile marker. 3: a puff of dust. */
export const FX_F = `in vec2 uv;uniform vec4 col;uniform float kind,time;out vec4 o;${NOISE}
void main(){if(kind<.5){float d=max(0.,1.-length(uv));o=vec4(col.rgb*d*d*d*col.a,0);}
 else if(kind<1.5){vec2 p=uv;float y=(1.-p.y)*.5;p.x+=(ns(vec2(p.x*2.,p.y*2.2+time*3.4))-.5)*y*1.3;float wd=.52*pow(1.-y,.65)*smoothstep(0.,.13,y);float f=smoothstep(wd,wd*.2,abs(p.x))*smoothstep(1.,.25,y+ns(vec2(p.x*3.,p.y*2.6+time*4.2))*.5);o=vec4(mix(vec3(.9,.18,.02),vec3(1.,.72,.28),smoothstep(.15,.8,f))*f*1.25*col.a,0);}
 else if(kind<2.5){vec2 a=abs(uv);float e=smoothstep(.80,.9,max(a.x,a.y));float al=col.a*(.22+.78*e);o=vec4(col.rgb*al,al);}
 else {float d=smoothstep(1.,.2,length(uv)+ns(uv*2.+col.a*9.)*.35);float al=d*col.a*.5;o=vec4(col.rgb*al,al);}}`;
