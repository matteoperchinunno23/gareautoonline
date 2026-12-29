// Cielo: diffusione atmosferica e nuvole volumetriche semplificate, cotte in una equirettangolare HDR
// usata come sfondo, per la nebbia e per l'illuminazione d'ambiente (IBL).
import { THREE, U } from './util.js';
const FS = `precision highp float; varying vec2 vUv; uniform vec3 sun; uniform float cloud, night, haze, seed;
#define PI 3.14159265
float h(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float v=0.,a=.5; for(int i=0;i<6;i++){ v+=a*ns(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return v; }
const float Re=6371e3, Ra=6471e3, Hr=8000., Hm=1200.; const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6);
float sph(vec3 o, vec3 d, float r){ float b=dot(o,d), c=dot(o,o)-r*r, q=b*b-c; return q<0.?-1.:-b+sqrt(q); }
vec3 atmo(vec3 d, vec3 s, float mie){ vec3 o=vec3(0,Re+60.,0); float t=sph(o,d,Ra), g=sph(o,d,Re); if(d.y<0.) { float b=dot(o,d); float q=b*b-(dot(o,o)-Re*Re); if(q>0.) t=min(t,max(1000.,-b-sqrt(q))); } float dt=t/18.; float oR=0.,oM=0.; vec3 sR=vec3(0),sM=vec3(0); float bM=2.1e-5*mie; for(int i=0;i<18;i++){ vec3 p=o+d*(float(i)+.5)*dt; float ht=length(p)-Re; float dr=exp(-ht/Hr)*dt, dm=exp(-ht/Hm)*dt; oR+=dr; oM+=dm; float tl=sph(p,s,Ra)/6.; float lR=0.,lM=0.; bool hit=false; for(int j=0;j<6;j++){ vec3 q=p+s*(float(j)+.5)*tl; float hq=length(q)-Re; if(hq<0.) { hit=true; } lR+=exp(-max(hq,0.)/Hr)*tl; lM+=exp(-max(hq,0.)/Hm)*tl; } if(!hit||s.y>-.12){ vec3 tau=bR*(oR+lR)+bM*1.1*(oM+lM); vec3 a=exp(-tau); sR+=a*dr; sM+=a*dm; } }
 float mu=dot(d,s), gg=.76; float pR=3./(16.*PI)*(1.+mu*mu), pM=3./(8.*PI)*((1.-gg*gg)*(1.+mu*mu))/((2.+gg*gg)*pow(1.+gg*gg-2.*gg*mu,1.5)); return 20.*(sR*bR*pR+sM*bM*pM); }
void main(){ float ph=(vUv.x-.5)*2.*PI, th=(vUv.y-.5)*PI; vec3 d=vec3(cos(th)*cos(ph), sin(th), cos(th)*sin(ph)); vec3 dh=normalize(vec3(d.x,max(d.y,.004),d.z)); vec3 s=normalize(sun);
 vec3 c=atmo(dh,s,1.+haze*2.); float day=smoothstep(-.1,.12,s.y); vec3 nightC=mix(vec3(.010,.014,.026),vec3(.003,.005,.012),clamp(d.y*1.6,0.,1.)); nightC+=vec3(.05,.032,.016)*exp(-max(d.y,0.)*9.)*.55; 
 if(night>.5){ c=nightC; }
 vec3 sunC=night>.5?vec3(.02,.024,.035):atmo(normalize(s+vec3(0,.02,0)),s,1.)*.35+vec3(1.0,.82,.62)*smoothstep(-.05,.35,s.y)*3.2;
 vec3 amb=night>.5?vec3(.02,.018,.018):mix(atmo(vec3(0,1,0),s,1.)*1.1,vec3(dot(sunC,vec3(.12))),.45);
 float cover=0.; vec3 cc=vec3(0); if(d.y>.0){ vec3 p=vec3(dh.x/(dh.y+.09),0.,dh.z/(dh.y+.09))*.9+seed*31.; float w=fbm(p*.45+4.)*.7; float f=fbm(p+w)+.12*fbm(p*4.3); float lo=mix(.74,.18,cloud); cover=smoothstep(lo,lo+mix(.22,.42,cloud),f); vec3 lp=p+normalize(vec3(s.x,0.,s.z)+1e-4)*.16; float f2=fbm(lp+w)+.12*fbm(lp*4.3); float lit=clamp(.62-(f2-f*.35-.25)*1.25,0.05,1.); float thick=smoothstep(lo,lo+.7,f); float mu=max(dot(d,s),0.); vec3 bright=sunC*(.34*lit+.55*pow(mu,14.)*(1.-thick))+amb*.75; vec3 dark=amb*mix(.75,.42,cloud); cc=mix(bright,dark,thick*mix(.35,.88,cloud)); float hz=exp(-max(d.y,0.)*mix(14.,7.,cloud)); cover*=1.-exp(-d.y*22.); cc=mix(cc,mix(c,amb*.8,cloud*.8),hz*.7); }
 float gr=dot(c,vec3(.3,.5,.2)); c=mix(c,mix(vec3(gr),amb*.85,.6),cloud*.75); c=mix(c,cc,cover*(.92));
 if(d.y<0.){ vec3 gnd=mix(c,vec3(.10,.11,.08)*(dot(amb,vec3(.33))*1.2+dot(sunC,vec3(.33))*.25*max(s.y,0.)),smoothstep(0.,-.18,d.y)); c=gnd; }
 gl_FragColor=vec4(max(c,0.),1.); }`;
export class Sky {
  constructor(renderer) {
    this.r = renderer; this.rt = new THREE.WebGLRenderTarget(1536, 768, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping }); this.rt.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.u = { sun: { value: new THREE.Vector3() }, cloud: { value: 0 }, night: { value: 0 }, haze: { value: 0 }, seed: { value: Math.random() } }; this.m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: FS, depthTest: false, depthWrite: false });
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m); this.q.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.q); this.cam = new THREE.Camera(); this.pm = new THREE.PMREMGenerator(renderer); this.lastCloud = -9;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { t: { value: this.rt.texture }, sun: this.u.sun, night: this.u.night, cloud: this.u.cloud, sunI: { value: 0 }, flash: { value: 0 } }, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.); gl_Position=p.xyww; }', fragmentShader: 'varying vec3 d; uniform sampler2D t; uniform vec3 sun; uniform float sunI, flash, night, cloud; float hs(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } void main(){ vec3 v=normalize(d); vec2 uv=vec2(atan(v.z,v.x)/6.2831853+.5, asin(clamp(v.y,-1.,1.))/3.14159265+.5); vec3 c=textureLod(t,uv,0.).rgb; float m=dot(v,normalize(sun)); c+=vec3(1.,.86,.68)*sunI*(smoothstep(.99992,.99997,m)*60.+pow(max(m,0.),900.)*1.6); if(night>.5&&v.y>.02){ vec3 q=v*130., id=floor(q), f=fract(q)-.5; float r=hs(id); float a=max(abs(c.r),.0)*20.; c+=step(.978,r)*smoothstep(.16,.02,length(f))*vec3(.8,.88,1.)*(.05+.6*hs(id+7.)*hs(id+3.))*(1.-cloud)*smoothstep(.02,.3,v.y); } c+=flash*vec3(.7,.8,1.)*.9; c=clamp(c,vec3(0.),vec3(120.)); gl_FragColor=vec4(c,1.); }' })); this.dome.frustumCulled = false; this.dome.renderOrder = -10;
  }
  bake(scene, el, az, cloud, haze) {
    const e = el * Math.PI / 180, a = az * Math.PI / 180; this.u.sun.value.set(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)); this.u.cloud.value = cloud; this.u.night.value = el < -6 ? 1 : 0; this.u.haze.value = haze; this.lastCloud = cloud;
    const old = this.r.getRenderTarget(); this.r.setRenderTarget(this.rt); this.r.render(this.sc, this.cam); this.r.setRenderTarget(old); const e2 = this.pm.fromEquirectangular(this.rt.texture); if (this.env) this.env.dispose(); this.env = e2; scene.environment = e2.texture; this.dome.material.uniforms.sunI.value = el > 0 ? Math.pow(1 - cloud, 1.4) : 0; U.uSun.value.copy(this.u.sun.value);
  }
}
