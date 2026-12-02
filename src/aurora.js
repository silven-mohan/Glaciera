export function createWinterSkyMaterial(THREE) {
  return new THREE.ShaderMaterial({
    uniforms: {
      R: { value: new THREE.Vector2(1, 1) },
      T: { value: 20 },
      L: { value: new THREE.Vector2(0, 0.2) },
      uGain: { value: 1 },
      uAurora: { value: 0 },
      uCamRot: { value: new THREE.Matrix3() },
      uFocal: { value: 0.94 },
      uMoonDir: { value: new THREE.Vector3(-35, 28, -125).normalize() },
      uLinearOutput: { value: 0 },
    },
    vertexShader: `attribute vec2 p; void main(){ gl_Position = vec4(p,1.,1.); }`,
    fragmentShader: `
precision highp float;
uniform vec2 R; uniform float T; uniform vec2 L; uniform float uGain; uniform float uAurora;
uniform mat3 uCamRot; uniform float uFocal; uniform vec3 uMoonDir; uniform float uLinearOutput;
vec3 viewRay(vec2 q){ return normalize(uCamRot*vec3(q.x,q.y,-uFocal)); }

mat2 mm2(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
const mat2 m2=mat2(.95534,.29552,-.29552,.95534);
float tri(float x){return clamp(abs(fract(x)-.5),.01,.49);}
vec2 tri2(vec2 p){return vec2(tri(p.x)+tri(p.y),tri(p.y+tri(p.x)));}
float triNoise(vec2 p,float spd){
  float z=1.8,z2=2.5,rz=0.;
  p*=mm2(p.x*.06); vec2 bp=p;
  for(float i=0.;i<5.;i++){
    vec2 dg=tri2(bp*1.85)*.75; dg*=mm2(T*spd);
    p-=dg/z2; bp*=1.3; z2*=.45; z*=.42;
    p*=1.21+(rz-1.)*.02;
    rz+=tri(p.x+tri(p.y))*z;
    p*=-m2;
  }
  return clamp(1./pow(rz*29.,1.3),0.,.55);
}
float h21(vec2 n){return fract(sin(dot(n,vec2(12.9898,4.1414)))*43758.5453);}
vec3 aurora(vec3 ro,vec3 rd){
  vec3 col=vec3(0.); vec4 avg=vec4(0.);
  for(float i=0.;i<40.;i++){
    float of=.006*h21(gl_FragCoord.xy)*smoothstep(0.,15.,i);
    float pt=((.8+pow(i,1.4)*.0027)-ro.y)/(rd.y*2.+.4)-of;
    float rz=triNoise((ro+pt*rd).zx,.06);
    float a=i/40.;
    vec3 tint=mix(vec3(.85,.25,1.),vec3(.12,1.,.45),smoothstep(0.,.2,a));
    tint=mix(tint,vec3(1.,.1,.18),smoothstep(.55,.95,a));
    avg=mix(avg,vec4(tint*rz,rz),.5);
    col+=avg.rgb*exp2(-i*.045-2.5)*smoothstep(0.,5.,i);
  }
  col*=clamp(rd.y*15.+.4,0.,1.);
  return col*1.9;
}

float hw(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float h31(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hw(i),hw(i+vec2(1.,0.)),f.x), mix(hw(i+vec2(0.,1.)),hw(i+vec2(1.,1.)),f.x), f.y);
}
float fbm(vec2 p){
  float a=.5, s=0.;
  for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; }
  return s;
}
float gh(vec2 p){ return fbm(p*.25)*2.2+fbm(p*1.1)*.18; }
vec3 stars(vec3 rd, float band){
  vec3 c=vec3(0.);
  for(int k=0;k<3;k++){
    float sc = k==0 ? 60. : (k==1 ? 28. : 112.);
    float thr = k==0 ? .955-band*.035 : (k==1 ? .987 : .976);
    float sz = k==0 ? .09 : (k==1 ? .08 : .035);
    vec3 p=rd*sc, id=floor(p), f=p-id;
    float r=h31(id+float(k)*17.);
    if(r>thr){
      vec3 o=.3+.4*vec3(h31(id+1.7),h31(id+5.3),h31(id+9.1));
      float b=1.-smoothstep(0.,sz,length(f-o));
      float tw=.65+.35*sin(T*(1.5+r*4.)+r*60.);
      vec3 tint=mix(vec3(.7,.82,1.),vec3(1.,.92,.78),h31(id+3.3));
      float layerGain = k==0 ? 1.0 : (k==1 ? 1.7 : 1.15);
      c+=tint*b*b*tw*layerGain*(((r-thr)/(1.-thr))*.7+.3);
    }
  }
  return c;
}
vec3 winterSky(vec3 r,float band){
  float hh=clamp(r.y,0.,1.);
  vec3 zen=vec3(.006,.014,.05), mid=vec3(.025,.06,.15), hor=vec3(.09,.19,.29);
  vec3 c=mix(hor,mid,smoothstep(0.,.28,hh));
  c=mix(c,zen,smoothstep(.15,1.,hh));
  c+=vec3(.02,.05,.06)*exp(-r.y*9.);
  vec3 mn=normalize(vec3(.35,.75,.45));
  float md0=dot(r,mn);
  float milkyBand=exp(-md0*md0*14.);
  vec2 mp=vec2(r.x+r.y*.5,r.z)*7.;
  float dust=fbm(mp);
  c+=vec3(.2,.25,.42)*milkyBand*(.25+.9*dust)*.3;
  c*=1.-milkyBand*smoothstep(.55,.8,fbm(mp*2.1+3.))*.45;
  c+=stars(r,band)*smoothstep(0.,.12,r.y);
  return c+aurora(vec3(0.,.22,-6.7),r)*uAurora;
}
float h11(float x){return fract(sin(x*127.1)*43758.5453);}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h11(i),h11(i+1.),f);}
float mtn(float az){return .02+.05*n1(az*2.2+3.)+.03*n1(az*6.)+.012*n1(az*17.)+.004*n1(az*45.);}
float snow(vec2 fc){
  float s=0.;
  for(int i=0;i<5;i++){
    float fi=float(i), sc=8.+fi*6.;
    vec2 p=fc/R.y*sc;
    p.y+=T*(.16-fi*.025)*sc;
    p.x+=(sin(T*.35+fi*2.)*.5+T*.02)*sc*.1 + L.x*sc*.5;
    p.y-=L.y*sc*.5;
    p+=vec2(fi*13.7,fi*7.3);
    vec2 id=floor(p), f=fract(p);
    float r=hw(id);
    if(r<.3){
      vec2 c=.25+.5*vec2(hw(id+3.1),hw(id+8.7));
      c.x+=sin(T*(.8+r*6.)+r*90.)*.12;
      float rad=.02+.028*hw(id+1.9);
      s+=smoothstep(rad,rad*.25,length(f-c))*(1.-fi*.14);
    }
  }
  return s;
}
vec3 smallStars(vec3 rd){
  vec2 skyPoint=vec2(atan(rd.x,rd.z),asin(clamp(rd.y,-1.,1.)));
  vec2 grid=skyPoint*vec2(140.,90.);
  vec2 cell=floor(grid);
  vec2 local=fract(grid);
  float seed=hw(cell+vec2(19.,7.));
  if(seed<.996) return vec3(0.);
  vec2 point=.18+.64*vec2(hw(cell+3.1),hw(cell+8.7));
  float distanceToStar=length(local-point);
  float radius=.12+.08*hw(cell+13.4);
  float core=1.-smoothstep(radius*.35,radius,distanceToStar);
  float halo=exp(-distanceToStar*48.)*.12;
  float twinkle=.35+.65*(.5+.5*sin(T*(2.2+seed*4.)+seed*91.));
  vec3 tint=mix(vec3(.68,.82,1.),vec3(1.),hw(cell+5.3));
  return tint*(core+halo)*twinkle;
}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;
  vec3 rd=viewRay(uv);
  float hh=clamp(rd.y,0.,1.);
  vec3 zen=vec3(.006,.014,.05), mid=vec3(.025,.06,.15), hor=vec3(.09,.19,.29);
  vec3 col=mix(hor,mid,smoothstep(0.,.28,hh));
  col=mix(col,zen,smoothstep(.15,1.,hh));
  float below=1.-smoothstep(-.35,0.,rd.y);
  col=mix(col,vec3(.035,.07,.12),below);
  float vis=smoothstep(-.02,.16,rd.y);
  float md0=dot(rd,normalize(vec3(.35,.75,.45)));
  float band=exp(-md0*md0*14.);
  vec2 mp=vec2(rd.x+rd.y*.5,rd.z)*7.;
  float dust=fbm(mp);
  col+=vec3(.2,.25,.42)*band*(.25+.9*dust)*.3*vis;
  col*=1.-band*smoothstep(.55,.8,fbm(mp*2.1+3.))*.45;
  if(uAurora>.001){
    float auroraHeight=mix(4.,150.,uAurora);
    vec2 auroraUv=uv+vec2(0.,auroraHeight/R.y);
    vec3 auroraRay=viewRay(auroraUv);
    col+=aurora(vec3(0.,.22,-6.7),auroraRay)*uAurora*smoothstep(-.02,.16,auroraRay.y);
  }
  vec3 mdir=normalize(vec3(-.4,.8,.3));
  col+=stars(rd,band)*vis;
  col+=smallStars(rd)*vis;
  { float md=dot(rd,uMoonDir); float disc=smoothstep(.99965,.99975,md);
    float halo=pow(max(md,0.),240.)*.30+pow(max(md,0.),20.)*.05;
    col+=vec3(.86,.93,1.)*(disc*2.4+halo)*vis; }
  float seg=floor(T/9.), ph=fract(T/9.);
  if(ph<.09){
    float s=ph/.09;
    vec2 a=vec2(hw(vec2(seg,1.))*1.4-.7,.15+hw(vec2(seg,2.))*.3);
    vec2 d=normalize(vec2(-.8,-.45));
    vec2 q=uv-(a+d*s*.7);
    float along=dot(q,-d);
    float perp=length(q+d*along);
    col+=vec3(.8,.9,1.)*smoothstep(.0025,0.,perp)*smoothstep(.22,0.,along)*step(0.,along)*(1.-s);
  }
  if(rd.y<0.){
    float gt=1.6/max(-rd.y,.001);
    vec2 gp=rd.xz*gt;
    float h0=gh(gp), hx=gh(gp+vec2(.2,0.)), hz=gh(gp+vec2(0.,.2));
    float fogk=1.-exp(-gt*.025);
    vec3 gn=normalize(mix(normalize(vec3(-(hx-h0)/.2,1.,-(hz-h0)/.2)),vec3(0.,1.,0.),fogk));
    float dif=clamp(dot(gn,mdir),0.,1.);
    vec3 g=vec3(.08,.13,.23)*(.4+.6*gn.y)+vec3(.5,.62,.9)*dif*.5;
    float cr=hw(floor(gp*7.));
    float spk=step(.97,cr)*pow(.5+.5*sin(T*3.+cr*80.),6.)*exp(-gt*.05);
    g+=vec3(.8,.9,1.)*spk*(.3+dif);
    g=mix(g,hor*.9,fogk);
    col=mix(col,g,1.-smoothstep(-.006,0.,rd.y));
  }
  col+=hor*.25*exp(-abs(rd.y)*9.);
  col*=1.-.35*dot(uv,uv);
  col+=(hw(gl_FragCoord.xy+fract(T))-.5)/160.;
  col=1.-exp(-col*1.3);
  col=pow(col,vec3(.9));
  col=mix(col,pow(max(col,0.),vec3(2.2)),uLinearOutput);
  gl_FragColor=vec4(col,1.);
}`,
    depthTest: true,
    depthWrite: false,
  });
}