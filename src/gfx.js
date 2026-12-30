// Rendering pipeline: HDR sky, shadow cascades, planar reflection, occlusion queries, volumetrics + AO, bloom, tone mapping.
import * as THREE from 'three';
import { U, COMMON, SHADOW_GLSL, setShadowQuality } from './materials.js';
import { R } from './planet.js';
import { settings, saveSettings } from './settings.js';
import { ANISO } from './textures.js';
import { clamp, lerp, smooth } from './noise.js';

const FSQ_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const HF = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false };
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));

const SKY_EQUIRECT = /* glsl */ `
varying vec2 vUv; uniform highp sampler3D uNoise; uniform vec3 uDir, uSunC; uniform float uEl;
float n(vec3 p){ return texture(uNoise, p).r; }
float clouds(vec2 p){ float d = 0., a = .5; vec3 q = vec3(p*.05, .37); for(int i=0;i<6;i++){ d += a*(texture(uNoise,q).r*.6 + texture(uNoise,q*1.7+.3).b*.4); q *= 2.07; q.z += .13; a *= .5; } return d; }
void main(){
  float az = (vUv.x-.5)*6.2831853, el = (vUv.y-.5)*3.14159265;
  vec3 d = vec3(cos(el)*cos(az), sin(el), cos(el)*sin(az));
  float y = max(d.y, 0.), mu = dot(d, uDir), low = 1.-smoothstep(.05,.45,uEl);
  vec3 zen = mix(vec3(.03,.24,.88), vec3(.10,.10,.48), low), hor = mix(vec3(.42,.80,1.05), vec3(1.15,.55,.42), low*.8);
  vec3 c = mix(hor, zen, 1.-exp(-y*2.7));
  c += hor*.28*exp(-y*12.);
  c += uSunC*(.10*pow(max(mu,0.),6.) + .28*pow(max(mu,0.),48.) + 1.6*pow(max(mu,0.),600.));
  if(d.y > .015){
    // Clean cumulus with a lit side and a coloured shadow side.
    vec2 p = d.xz/(d.y+.16);
    float k = clouds(p*.8), e = clouds((p + uDir.xz*.45/(uDir.y+.3))*.8), cov = smoothstep(.535,.60,k), sh = clamp(1.-(e-.47)*3.6, 0., 1.);
    vec3 cc = mix(mix(zen,hor,.75)*.95+.10, vec3(1.02)+uSunC*.42, smoothstep(.15,.85,sh)) + uSunC*pow(max(mu,0.),10.)*.5*(1.-cov);
    c = mix(c, cc, cov*smoothstep(.02,.16,d.y)*.96);
  }
  if(d.y < 0.) c = mix(hor*1.02, mix(hor, zen, .45)*.72, smoothstep(0.,-.5,d.y));
  gl_FragColor = vec4(c, 1.);
}`;

const SKY_FRAG = /* glsl */ `
${COMMON}
varying vec3 vD; uniform sampler2D uEnv; uniform float uDip;
float h31(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
void main(){
  vec3 d = normalize(vD), l = uEnvRot*d;
  vec2 uv = vec2(atan(l.z,l.x)/(2.*PI)+.5, asin(clamp(l.y,-1.,1.))/PI+.5);
  // The higher you stand, the lower the horizon of a small planet sits: slide the sky down with it.
  float hz = .5 - uDip/PI; uv.y = uv.y > hz ? .5 + (uv.y-hz)/(1.-hz)*.5 : uv.y/max(hz,.001)*.5;
  vec3 c = textureLod(uEnv, uv, 0.).rgb;
  float mu = dot(d, uSun);
  if(uSpace > .001){
    vec3 q = d*210., i = floor(q); float s = h31(i), r = length(fract(q)-.5);
    vec3 st = vec3(smoothstep(.985,1.,s)*smoothstep(.42,.05,r)*4.)*mix(vec3(1.,.8,.6), vec3(.7,.85,1.), h31(i+7.));
    float neb = texture(uNoise, d*.7).r*texture(uNoise, d*1.9+.4).b;
    st += vec3(.16,.05,.22)*smoothstep(.22,.55,neb)*.5 + vec3(.02,.05,.12)*texture(uNoise, d*.4+.2).g + vec3(.004,.005,.012);
    c = mix(c, st, uSpace);
  }
  c += uSunCol*(smoothstep(.99955,.99975,mu)*30. + pow(max(mu,0.),900.)*.8);
  gl_FragColor = vec4(c, 1.);
}`;

// Half-resolution pass: ray-marched sunlight through the shadow cascades (rgb) + ambient occlusion (a).
const VOL_FRAG = /* glsl */ `
${COMMON}
${SHADOW_GLSL}
varying vec2 vUv; uniform highp sampler2D tDepth; uniform mat4 uInvP, uInvV; uniform vec3 uCam; uniform vec2 uPx; uniform float uFar, uStrength, uAO, uAspect;
vec3 vpos(vec2 uv){ float z = texture(tDepth, uv).r; vec4 p = uInvP*vec4(vec3(uv, z)*2.-1., 1.); return p.xyz/p.w; }
void main(){
  vec3 vp = vpos(vUv), w = (uInvV*vec4(vp,1.)).xyz, d = w - uCam; float L = length(d); d /= L;
  float j = ign(gl_FragCoord.xy + 5.3*fract(uTime*7.));
  vec3 sc = vec3(0.);
  #if STEPS > 0
    float end = min(L, uFar), mu = dot(d, uSun), g = .72;
    float ph = .12 + .9*(1.-g*g)/pow(1.+g*g-2.*g*mu, 1.5)*.25, s = 0.;
    for(int i=0;i<STEPS;i++){
      float t = (float(i)+j)/float(STEPS); t *= t; t *= end;
      float dt = 2.*sqrt(t/end)*end/float(STEPS);
      vec3 p = uCam + d*t; float v = 1.;
      for(int c=0;c<3;c++){ vec3 q = (uShadowMat[c]*vec4(p,1.)).xyz; if(all(greaterThan(q.xy,vec2(.01))) && all(lessThan(q.xy,vec2(.99)))){ v = shadowRaw(p, c); break; } }
      float dust = .55 + texture(uNoise, p/uS*.09 + vec3(uTime*.015)).r*.9;
      s += v*dt*dust*exp(-t/uFar*1.2);
    }
    sc = uSunCol*ph*(s/uFar)*uStrength*(1.-uSpace);
  #endif
  float ao = 1.;
  if(uAO > .5 && L < uS*90. && L > uS*.065){
    vec3 px = vpos(vUv+vec2(uPx.x,0.)) , py = vpos(vUv+vec2(0.,uPx.y)), mx = vpos(vUv-vec2(uPx.x,0.)), my = vpos(vUv-vec2(0.,uPx.y));
    vec3 dx = abs(px.z-vp.z) < abs(mx.z-vp.z) ? px-vp : vp-mx, dy = abs(py.z-vp.z) < abs(my.z-vp.z) ? py-vp : vp-my, n = normalize(cross(dx,dy));
    float rad = uS*.45 + L*.02, o = 0.; float rs = clamp(rad/-vp.z*.7, uPx.x*3., .22);
    for(int i=0;i<8;i++){
      vec2 u = vUv + vogel(i, 8., j*6.283)*rs*vec2(1.,uAspect); vec3 q = vpos(u) - vp; float l = length(q)+1e-5;
      o += max(dot(n,q)/l - .12, 0.)*smoothstep(rad*2., rad*.4, l);
    }
    ao = clamp(1.-o*.26, 0., 1.);
  }
  gl_FragColor = vec4(sc, ao);
}`;
const BLUR_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tIn; uniform highp sampler2D tDepth; uniform vec2 uDir; uniform vec2 uNF;
float lz(vec2 u){ float z = texture(tDepth,u).r; return uNF.x*uNF.y/(uNF.y - z*(uNF.y-uNF.x)); }
void main(){ float z0 = lz(vUv), w = 0.; vec4 s = vec4(0.);
  for(int i=-3;i<=3;i++){ vec2 u = vUv + uDir*float(i); float k = exp(-float(i*i)*.16)*exp(-abs(lz(u)-z0)/z0*22.); s += texture(tIn,u)*k; w += k; }
  gl_FragColor = s/w; }`;
const DOWN_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx; uniform float uFirst;
vec3 t(vec2 o){ vec3 c = min(texture(tIn, vUv+o*uPx).rgb, vec3(40.)); return uFirst > .5 ? c/(1.+max(c.r,max(c.g,c.b))) : c; }
void main(){ vec3 c = t(vec2(0.))*.125 + (t(vec2(-1.,-1.))+t(vec2(1.,-1.))+t(vec2(-1.,1.))+t(vec2(1.,1.)))*.125 + (t(vec2(-2.,-2.))+t(vec2(2.,-2.))+t(vec2(-2.,2.))+t(vec2(2.,2.)))*.03125 + (t(vec2(0.,2.))+t(vec2(0.,-2.))+t(vec2(2.,0.))+t(vec2(-2.,0.)))*.0625;
  if(uFirst > .5){ c = c/max(1.-max(c.r,max(c.g,c.b)), .03); float b = max(c.r,max(c.g,c.b)); c *= max(b-1.05,0.)/max(b,1e-3); }
  gl_FragColor = vec4(c,1.); }`;
const UP_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx;
void main(){ vec3 c = texture(tIn,vUv).rgb*4.; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) if(i!=0||j!=0) c += texture(tIn, vUv+vec2(i,j)*uPx).rgb*((i==0||j==0)?2.:1.); gl_FragColor = vec4(c/16.,1.); }`;
const FINAL_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tHdr, tVol, tBloom; uniform vec2 uPx; uniform float uBloom, uExp, uFxaa, uFade, uTime, uBite, uVolOn;
vec3 tone(vec3 x){ // ACES fitted, keeps jelly saturated
  x = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*x;
  x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x, 0., 1.); }
vec3 comp(vec2 uv){ vec3 c = texture(tHdr, uv).rgb; vec4 v = uVolOn > .5 ? texture(tVol, uv) : vec4(0.,0.,0.,1.);
  c = c*mix(1., v.a, .85) + v.rgb; c += texture(tBloom, uv).rgb*uBloom; return tone(c*uExp); }
float lum(vec3 c){ return dot(c, vec3(.3,.59,.11)); }
void main(){
  vec2 p = vUv-.5; vec2 uv = .5 + p*(1.-uBite*.035*dot(p,p)*4.);
  vec3 c = comp(uv);
  if(uFxaa > .5){
    vec3 a = comp(uv+vec2(-1.,-1.)*uPx*.6), b = comp(uv+vec2(1.,-1.)*uPx*.6), d = comp(uv+vec2(-1.,1.)*uPx*.6), e = comp(uv+vec2(1.,1.)*uPx*.6);
    float la=lum(a),lb=lum(b),ld=lum(d),le=lum(e),lc=lum(c), mn=min(lc,min(min(la,lb),min(ld,le))), mx=max(lc,max(max(la,lb),max(ld,le)));
    if(mx-mn > max(.04, mx*.1)){ vec2 g = vec2(-((la+lb)-(ld+le)), (la+ld)-(lb+le)); g = clamp(g/(min(abs(g.x),abs(g.y))+.02), -6., 6.)*uPx; c = .5*(comp(uv+g*(1./3.-.5)) + comp(uv+g*(2./3.-.5))); }
  }
  c = max(mix(vec3(lum(c)), c, 1.24), 0.);
  c *= 1.-.2*smoothstep(.35,.95,length(p)*1.15);
  c = mix(12.92*c, 1.055*pow(max(c,1e-5), vec3(1./2.4))-.055, step(.0031308, c));
  c += (fract(52.98*fract(dot(gl_FragCoord.xy, vec2(.0671,.00584))))-.5)/255.;
  gl_FragColor = vec4(mix(c, vec3(0.), uFade), 1.);
}`;

const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), M1 = new THREE.Matrix4(), Q1 = new THREE.Quaternion();

export class Gfx {
  constructor(canvas) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }));
    r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false; r.setPixelRatio(1);
    this.gl = r.getContext();
    this.scene = new THREE.Scene(); this.shadowScene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = true;
    this.cam = new THREE.PerspectiveCamera(80, 1, 0.05, 5000); this.scene.add(this.cam);
    this.reflCam = new THREE.PerspectiveCamera(); this.shCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fsScene = new THREE.Scene(); this.fsCam = new THREE.Camera(); this.fsMesh = new THREE.Mesh(tri); this.fsMesh.frustumCulled = false; this.fsScene.add(this.fsMesh);
    this.sunLocal = new THREE.Vector3(); this.frameQ = new THREE.Quaternion(); this.scale = 1; this.frame = 0; this.fade = 0; this.bitePulse = 0;
    this.env = new THREE.WebGLRenderTarget(1024, 512, { ...HF, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping });
    U.uEnv.value = this.env.texture;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww; }', fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false }));
    this.sky.frustumCulled = false; this.sky.renderOrder = 5; this.scene.add(this.sky);
    // Atmosphere shell for the view from space.
    this.air = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), new THREE.ShaderMaterial({ uniforms: { ...U, uK: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
      vertexShader: 'varying vec3 vN, vV; void main(){ vec4 w = modelMatrix*vec4(position,1.); vN = normalize(position); vV = w.xyz-cameraPosition; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: COMMON + 'varying vec3 vN, vV; uniform float uK; void main(){ float f = max(dot(normalize(vV), vN), 0.); float s = smoothstep(-.35,.6,dot(vN,uSun)); gl_FragColor = vec4(vec3(.25,.6,1.4)*pow(f,2.6)*s*2.2*uSpace*uK, 1.); }' }));
    this.air.renderOrder = 6; this.scene.add(this.air);
    this.fs = {
      sky: this.pass(SKY_EQUIRECT, { uNoise: U.uNoise, uDir: { value: this.sunLocal }, uSunC: U.uSunCol, uEl: { value: 0 } }),
      vol: null, blur: this.pass(BLUR_FRAG, { tIn: { value: null }, tDepth: { value: null }, uDir: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() } }),
      down: this.pass(DOWN_FRAG, { tIn: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } }),
      up: this.pass(UP_FRAG, { tIn: { value: null }, uPx: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true }),
      final: this.pass(FINAL_FRAG, { tHdr: { value: null }, tVol: { value: null }, tBloom: { value: null }, uPx: { value: new THREE.Vector2() }, uBloom: { value: 0.1 }, uExp: { value: 1 }, uFxaa: { value: 0 }, uFade: { value: 0 }, uTime: U.uTime, uBite: { value: 0 }, uVolOn: { value: 0 } }),
    };
    this.casc = [0, 1, 2].map(() => ({ c: new THREE.Vector3(), r: 1 }));
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1); this.boxMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    this.initQueries();
    this.fpsAvg = 60; this.slow = 0; this.fast = 0;
  }
  pass(frag, uniforms, opt = {}, defines = {}) { return new THREE.ShaderMaterial({ vertexShader: FSQ_VERT, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false, ...opt }); }
  blit(mat, target) { this.fsMesh.material = mat; this.r.setRenderTarget(target); this.r.render(this.fsScene, this.fsCam); }

  /** (Re)build everything that depends on the settings. */
  apply() {
    const s = settings, dispose = (t) => { t?.depthTexture?.dispose(); t?.dispose(); };
    setShadowQuality(s.shadows);
    dispose(this.shadowRT);
    const n = (this.shSize = [16, 1024, 1536, 2048, 2048][s.shadows]);
    this.shadowRT = new THREE.WebGLRenderTarget(n * 3, n, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.shadowRT.depthTexture = new THREE.DepthTexture(n * 3, n, THREE.UnsignedIntType); U.uShadowTex.value = this.shadowRT.depthTexture;
    this.shadowDirty = 3;
    const steps = [0, 10, 18, 32][s.volumetric];
    this.fs.vol?.dispose();
    this.fs.vol = this.pass(VOL_FRAG, { ...U, tDepth: { value: null }, uInvP: { value: new THREE.Matrix4() }, uInvV: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uPx: { value: new THREE.Vector2() }, uFar: { value: 100 }, uStrength: { value: 1 }, uAO: { value: 0 }, uAspect: { value: 1 } }, {}, { STEPS: steps, SHADOWS: s.shadows ? 1 : 0, BLOCKERS: 4, TAPS: 4 });
    U.uAlive.value = s.alive;
    const gl = this.gl, ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) for (const t of [U.uAlbedo.value, U.uNra.value]) { const id = t && this.r.properties.get(t).__webglTexture; if (id) { this.r.state.bindTexture(gl.TEXTURE_2D_ARRAY, id); gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, ANISO[s.preset] ?? 4); } }
    this.setSun(s.sun); this.scale = this.booted || !s.autoRes ? 1 : s.autoScale || 1; this.eco = this.booted || !s.autoRes ? 0 : s.autoEco || 0; this.booted = true; this.fpsAvg = s.fps || 60; this.resize(true);
  }
  setSun(deg) {
    const e = (deg * Math.PI) / 180, k = Math.sin(e), low = 1 - smooth(0.05, 0.6, k);
    this.sunLocal.set(Math.cos(e) * 0.8, k, Math.cos(e) * 0.6);
    U.uSunCol.value.set(3.5, lerp(3.25, 2.1, low), lerp(2.85, 1.05, low)).multiplyScalar(lerp(0.75, 1, smooth(0, 0.35, k)));
    U.uSkyUp.value.set(lerp(0.52, 0.46, low), lerp(0.66, 0.44, low), lerp(1.06, 0.82, low)); U.uSkyHor.value.set(lerp(0.66, 0.86, low), lerp(0.74, 0.58, low), lerp(0.98, 0.66, low)); U.uGround.value.set(0.42, 0.34, 0.4);
    this.fs.sky.uniforms.uEl.value = k;
    this.blit(this.fs.sky, this.env); this.r.setRenderTarget(null);
  }
  resize(force) {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2), most = ([0.9, 1.5, 2.4, 4.2][['low', 'medium', 'high', 'ultra'].indexOf(settings.preset)] ?? 2.4) * 1e6;
    // Sharp screens have four times the pixels: hold each quality level to a pixel budget instead of following them all the way.
    const k = Math.min(settings.res * dpr, Math.sqrt(most / (w * h))) * this.scale, W = Math.max(64, Math.round(w * k)), H = Math.max(64, Math.round(h * k));
    if (!force && W === this.w && H === this.h && this.cw === w && this.ch === h) return;
    this.w = W; this.h = H; this.cw = w; this.ch = h;
    const cap = Math.min(dpr, Math.max(1, Math.sqrt((most * 1.3) / (w * h))));
    this.r.setSize(Math.round(w * cap), Math.round(h * cap), false);
    for (const t of [this.hdr, this.volA, this.volB, this.refl, ...(this.mips || [])]) { t?.depthTexture?.dispose(); t?.dispose(); }
    this.hdr = new THREE.WebGLRenderTarget(W, H, { ...HF, depthBuffer: true, samples: settings.msaa });
    this.hdr.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    const hw = W >> 1, hh = H >> 1;
    this.volA = new THREE.WebGLRenderTarget(hw, hh, HF); this.volB = new THREE.WebGLRenderTarget(hw, hh, HF);
    this.mips = []; for (let i = 1, a = hw, b = hh; i <= 6 && a > 8 && b > 8; i++, a >>= 1, b >>= 1) this.mips.push(new THREE.WebGLRenderTarget(a, b, HF));
    const rk = [0, 0.4, 0.7][settings.planar];
    this.refl = rk ? new THREE.WebGLRenderTarget(Math.round(W * rk), Math.round(H * rk), { ...HF, depthBuffer: true }) : null;
    U.uRefl.value = this.refl?.texture ?? this.black;
    this.cam.aspect = w / h;
  }

  // ---- Hardware occlusion queries: cells hidden behind buildings and hills are skipped ----------------------
  initQueries() {
    const gl = this.gl; this.qPool = [];
    for (let i = 0; i < 56; i++) {
      const m = new THREE.Mesh(this.boxGeo, this.boxMat), q = { mesh: m, id: gl.createQuery(), cell: null, busy: false };
      m.visible = false; m.renderOrder = 4; m.frustumCulled = false;
      m.onBeforeRender = () => { if (q.cell && !q.busy && this.queryPass) { gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q.id); q.open = true; } };
      m.onAfterRender = () => { if (q.open) { gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); q.open = false; q.busy = true; } };
      this.scene.add(m); this.qPool.push(q);
    }
  }
  scheduleQueries(cells, S) {
    const gl = this.gl;
    for (const q of this.qPool) {
      if (q.busy && gl.getQueryParameter(q.id, gl.QUERY_RESULT_AVAILABLE)) { const seen = gl.getQueryParameter(q.id, gl.QUERY_RESULT); q.cell.hid = seen ? 0 : q.cell.hid + 1; q.busy = false; q.cell.asking = false; q.cell = null; }
      if (!q.busy) { if (q.cell) q.cell.asking = false; q.cell = null; q.mesh.visible = false; }
    }
    if (!settings.occlusion) return;
    cells.sort((a, b) => a.asked - b.asked);
    let i = 0;
    for (const q of this.qPool) {
      if (q.busy) continue;
      while (i < cells.length && cells[i].asking) i++;
      const c = cells[i++]; if (!c) break;
      q.cell = c; c.asking = true; c.asked = this.frame;
      c.box.getCenter(q.mesh.position); c.box.getSize(q.mesh.scale).addScalar(S * 0.5 + 1); q.mesh.visible = true;
    }
  }

  // ---- Shadows -----------------------------------------------------------------------------------------------
  shadows(focus, S, planet, objects) {
    if (!settings.shadows) { for (const i of U.uShadowInfo.value) i.w = 0; return; }
    const rad = [7 * S, 32 * S, 130 * S].map((r) => Math.min(r, R * 2.2)), sun = U.uSun.value, N = this.shSize, f = this.frame;
    const due = [f % 2 === 0, f % 4 === 1, f % 8 === 3].map((v) => v || this.shadowDirty > 0); // one cascade a frame
    if (this.shadowDirty) this.shadowDirty--;
    this.casc.forEach((c, i) => { if (due[i]) { c.r = rad[i]; c.c.copy(focus).addScaledVector(this.fwd, rad[i] * 0.55); if (S > R * 0.5) c.c.copy(focus).multiplyScalar(0.3); } });
    const cam = this.shCam, r = this.r; r.setRenderTarget(this.shadowRT);
    const rt = this.shadowRT; rt.scissorTest = true;
    for (let i = 0; i < 3; i++) {
      if (!due[i]) continue;
      const c = this.casc[i], tx = (c.r * 2) / N, depth = c.r * 2 + Math.min(700, 60 * S + 250) + c.r;
      cam.up.set(sun.y, sun.z, sun.x); cam.position.copy(sun); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
      // Snap to whole texels so shadow edges do not crawl as you walk.
      Q1.copy(cam.quaternion); V1.copy(c.c).applyQuaternion(Q1.clone().invert()); V1.x = Math.round(V1.x / tx) * tx; V1.y = Math.round(V1.y / tx) * tx; V1.applyQuaternion(Q1);
      cam.position.copy(V1).addScaledVector(sun, depth - c.r); cam.left = cam.bottom = -c.r; cam.right = cam.top = c.r; cam.near = 0; cam.far = depth + c.r * 0.5; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      M1.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      U.uShadowMat.value[i].copy(M1); U.uShadowInfo.value[i].set(c.r, tx, cam.far, 1);
      planet.shadowCull(c.c, c.r * 1.3, i === 2); objects.shadowList(c.c, c.r, S);
      rt.viewport.set(i * N, 0, N, N); rt.scissor.set(i * N, 0, N, N); r.setRenderTarget(rt); r.clear(false, true, false); r.render(this.shadowScene, cam);
    }
  }

  // ---- One frame ---------------------------------------------------------------------------------------------
  /** view: { pos, fwd, up, planetUp, S, focus, space } */
  render(view, planet, objects, dt, budget) {
    const { r, cam } = this, S = view.S; this.frame++; r.info.reset(); this.resize();
    cam.position.copy(view.pos); cam.up.copy(view.up); cam.lookAt(V1.copy(view.pos).add(view.fwd)); cam.fov = view.fov; cam.near = view.near ?? 0.045 * S; cam.far = Math.max(3200, view.pos.length() + R * 1.3) + S * 4;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); this.fwd = view.fwd;
    // Carry the sky frame along with the player's "up" so the sun keeps its place while walking round the globe.
    const up = view.planetUp; V1.set(0, 1, 0).applyQuaternion(this.frameQ);
    Q1.setFromUnitVectors(V1, up); this.frameQ.premultiply(Q1).normalize();
    U.uUp.value.copy(up); U.uSun.value.copy(this.sunLocal).applyQuaternion(this.frameQ).normalize();
    U.uEnvRot.value.setFromMatrix4(M1.makeRotationFromQuaternion(Q1.copy(this.frameQ).invert()));
    U.uTime.value += dt; U.uS.value = S; U.uSpace.value = view.space; U.uDip.value = view.space > 0.95 ? 0 : Math.acos(clamp(R / Math.max(R, view.pos.length()), 0, 1)) * 0.96; U.uFog.value = 0.00125 / Math.sqrt(S / 1.8); U.uRipT.value.addScalar(dt);
    this.sky.position.copy(cam.position); this.air.visible = view.space > 0.01 && planet.left > 0.02; const ar = Math.max(planet.maxR * 1.05, 10); this.air.scale.setScalar(ar); this.air.material.uniforms.uK.value = smooth(0.02, 0.5, planet.left);
    // Ground plane under the player for planar reflections.
    const gh = view.planeH; U.uReflPlane.value.set(up.x, up.y, up.z, gh);
    const frustum = (this.fr ??= new THREE.Frustum()).setFromProjectionMatrix(M1.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), frusta = [frustum];
    const refl = this.refl && this.eco < 1 && S < 40 && view.space < 0.01;
    U.uReflOn.value = refl ? 1 : 0;
    if (refl) {
      const c = this.reflCam, h = up.dot(cam.position) - gh;
      c.position.copy(cam.position).addScaledVector(up, -2 * h);
      const mir = (v) => v.addScaledVector(up, -2 * v.dot(up));
      V2.copy(view.fwd); mir(V2); V3.copy(cam.up); mir(V3); c.up.copy(V3); c.lookAt(V1.copy(c.position).add(V2));
      c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(true);
      U.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
      frusta.push((this.fr2 ??= new THREE.Frustum()).setFromProjectionMatrix(M1.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)));
    }
    this.pending = planet.update(cam.position, S, frustum, budget, view.detail);
    objects.cull(cam.position, frusta, planet, S);
    this.scheduleQueries(objects.candidates, S);
    this.shadows(view.focus, S, planet, objects);

    if (refl) {
      planet.group.visible = false; this.viewmodel && (this.viewmodel.visible = false); this.queryPass = false; for (const q of this.qPool) q.wasVisible = q.mesh.visible, q.mesh.visible = false;
      this.hideInRefl?.forEach((m) => { m.wasV = m.visible; m.visible = false; });
      U.uClip.value.set(up.x, up.y, up.z, 0); U.uReflOn.value = 0; const t = U.uRefl.value; U.uRefl.value = this.black;
      this.sky.position.copy(this.reflCam.position);
      r.setRenderTarget(this.refl); r.clear(); r.render(this.scene, this.reflCam);
      U.uClip.value.w = 1; U.uReflOn.value = 1; U.uRefl.value = t; planet.group.visible = true; this.viewmodel && (this.viewmodel.visible = true); this.sky.position.copy(cam.position);
      for (const q of this.qPool) q.mesh.visible = q.wasVisible; this.hideInRefl?.forEach((m) => { m.visible = m.wasV; });
    }
    this.queryPass = true;
    r.setRenderTarget(this.hdr); r.clear(); r.render(this.scene, cam);
    this.queryPass = false;

    const F = this.fs, fu = F.final.uniforms, useVol = (settings.volumetric > 0 || settings.ao) && this.eco < 2;
    if (useVol) {
      const v = F.vol.uniforms; v.tDepth.value = this.hdr.depthTexture; v.uInvP.value.copy(cam.projectionMatrixInverse); v.uInvV.value.copy(cam.matrixWorld); v.uCam.value.copy(cam.position); v.uPx.value.set(2 / this.w, 2 / this.h); v.uFar.value = S * 55; v.uStrength.value = settings.volStrength * 0.4; v.uAO.value = settings.ao ? 1 : 0; v.uAspect.value = cam.aspect;
      this.blit(F.vol, this.volA);
      const b = F.blur.uniforms; b.tDepth.value = this.hdr.depthTexture; b.uNF.value.set(cam.near, cam.far);
      b.tIn.value = this.volA.texture; b.uDir.value.set(2 / this.w, 0); this.blit(F.blur, this.volB);
      b.tIn.value = this.volB.texture; b.uDir.value.set(0, 2 / this.h); this.blit(F.blur, this.volA);
    }
    if (settings.bloom) {
      let src = this.hdr; const d = F.down.uniforms, u = F.up.uniforms;
      this.mips.forEach((m, i) => { d.tIn.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; this.blit(F.down, m); src = m; });
      for (let i = this.mips.length - 1; i > 0; i--) { const m = this.mips[i]; u.tIn.value = m.texture; u.uPx.value.set(1 / m.width, 1 / m.height); this.blit(F.up, this.mips[i - 1]); }
    }
    fu.tHdr.value = this.hdr.texture; fu.tVol.value = this.volA.texture; fu.uVolOn.value = useVol ? 1 : 0; fu.tBloom.value = settings.bloom ? this.mips[0].texture : this.black; fu.uBloom.value = settings.bloom ? 0.13 : 0; fu.uPx.value.set(1 / this.w, 1 / this.h); fu.uExp.value = settings.exposure * 1.0; fu.uFxaa.value = settings.msaa ? 0 : 1; fu.uFade.value = this.fade; this.bitePulse *= Math.exp(-dt * 9); fu.uBite.value = this.bitePulse;
    this.blit(F.final, null);
  }

  sun() { return U.uSun.value.clone(); }

  /** Holds the target frame rate: first by resolution, then by leaving out reflections (eco 1) and light shafts + ambient occlusion (eco 2). */
  autoRes(dt) {
    if (dt <= 0 || dt > 0.5) return;
    this.fpsAvg = lerp(this.fpsAvg, 1 / dt, 0.05);
    if (!settings.autoRes) { this.scale = 1; this.eco = 0; return; }
    const target = settings.fps || 60;
    if (this.fpsAvg < target * 0.86) { this.slow += dt; this.fast = 0; } else if (this.fpsAvg > target * 0.965) { this.fast += dt; this.slow = 0; } else this.slow = this.fast = 0;
    const was = this.scale + this.eco;
    if (this.slow > 0.7) { if (this.scale > 0.62) this.scale = clamp(this.scale * clamp(Math.sqrt(this.fpsAvg / target), 0.72, 0.94), 0.6, 1); else if (this.eco < 2) this.eco++; else this.scale = clamp(this.scale * 0.9, 0.45, 1); this.slow = 0; this.fast = -8; this.fpsAvg = target * 0.9; }
    else if (this.fast > 5) { if (this.scale < 1) this.scale = clamp(this.scale * 1.07, 0.45, 1); else if (this.eco > 0) this.eco--; this.fast = 0; }
    if (this.scale + this.eco !== was) { settings.autoScale = this.scale; settings.autoEco = this.eco; saveSettings(); }
  }
}

/** Send a jelly wave through the world. */
let rip = 0;
export function ripple(p, len, amp) {
  U.uRip.value[rip].set(p.x, p.y, p.z, amp); U.uRipT.value.setComponent(rip, 0); U.uRipL.value.setComponent(rip, len); rip = (rip + 1) % 3;
}
