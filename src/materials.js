// One physically based "uber" shader for the whole planet: terrain, objects, bitten objects and loose jelly.
import * as THREE from 'three';
import { TILE } from './textures.js';
import { FLAVOURS, LAYERS, SURFACE } from './data.js';

const lin = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
export const MAX_BITES = 64, MAX_PRIMS = 10;

/** Uniform objects shared by reference between every material. */
export const U = {
  uTime: { value: 0 },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Vector3(3, 2.8, 2.5) },
  uSkyUp: { value: new THREE.Vector3(0.3, 0.45, 0.8) },
  uSkyHor: { value: new THREE.Vector3(0.7, 0.8, 0.95) },
  uGround: { value: new THREE.Vector3(0.2, 0.18, 0.15) },
  uUp: { value: new THREE.Vector3(0, 1, 0) },
  uEnv: { value: null },
  uEnvRot: { value: new THREE.Matrix3() },
  uAlbedo: { value: null }, uNra: { value: null }, uNoise: { value: null },
  uTile: { value: TILE },
  uS: { value: 1.8 }, // player height in metres
  uAlive: { value: 1 },
  uDip: { value: 0 }, uSpace: { value: 0 },
  uFog: { value: 0.001 },
  uRip: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, // xyz centre, w amplitude
  uRipT: { value: new THREE.Vector3(9, 9, 9) },
  uRipL: { value: new THREE.Vector3(1, 1, 1) },
  uShadowTex: { value: null },
  uShadowMat: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] },
  uShadowInfo: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, // radius, texel, depth range, on
  uRefl: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 0 },
  uReflPlane: { value: new THREE.Vector4(0, 1, 0, 0) },
  uClip: { value: new THREE.Vector4(0, 0, 0, 1) },
  uLayerTo: { value: LAYERS.map((l) => l.to) },
  uLayerCol: { value: LAYERS.map((l) => (l.f < 0 ? new THREE.Vector3() : lin(FLAVOURS[l.f].color))) },
  uSurfCol: { value: ['sea', 'sand', 'grass', 'town', 'rock', 'snow'].map((b) => lin(FLAVOURS[SURFACE[b]].color)) },
};

export const COMMON = /* glsl */ `
#define PI 3.14159265
uniform float uTime, uS, uAlive, uSpace, uFog, uReflOn;
uniform vec3 uSun, uSunCol, uSkyUp, uSkyHor, uGround, uUp, uRipT, uRipL;
uniform vec4 uRip[3];
uniform mat3 uEnvRot;
uniform highp sampler3D uNoise;
`;

const RIPPLE = /* glsl */ `
// The whole world is jelly: every bite and stomp sends a ring through it.
vec3 ripple(vec3 w){
  vec3 o = vec3(0.);
  for(int i=0;i<3;i++){
    if(uRip[i].w <= 0. || uRipT[i] > 2.5) continue;
    vec3 d = w - uRip[i].xyz; float L = uRipL[i], r = length(d)/L;
    float a = uRip[i].w * exp(-r*.55) * exp(-uRipT[i]*2.6);
    o += normalize(w + vec3(0.,1e-3,0.)) * a * sin(r*4.2 - uRipT[i]*17.) * smoothstep(0., .35, r + uRipT[i]);
  }
  return o;
}`;

const VERT = /* glsl */ `
${COMMON}
${RIPPLE}
varying vec3 vW, vN, vP;
#ifdef TERRAIN
  attribute vec4 aGeo; attribute vec2 aTown; varying vec4 vGeo; varying vec2 vTown;
#else
  attribute vec4 aMat; varying vec4 vMat; varying vec3 vCol; varying vec3 vNL;
  flat varying vec3 vR0, vR1, vR2;
  uniform vec3 uTint;
#endif
#ifdef BITTEN
  varying vec3 vCam;
#endif
void main(){
  vec3 p = position, n = normal;
  mat4 mv = modelViewMatrix, mm = modelMatrix;
  #ifndef TERRAIN
    vCol = color; vMat = aMat * vec4(255., 1., 1., 1.); vP = p; vNL = n;
    vec3 tint = uTint;
    #ifdef USE_INSTANCING
      #ifdef USE_INSTANCING_COLOR
        tint *= instanceColor;
      #endif
      mv = mv * instanceMatrix; mm = mm * instanceMatrix;
    #endif
    vCol = mix(vCol, vCol * tint, vMat.w);
    #ifdef WOBBLE
      p += n * (sin(p.x*9. + uTime*7. + mm[3].x) + sin(p.y*8. - uTime*6.) + sin(p.z*10. + uTime*5.)) * .035 * WOBBLE;
    #endif
  #else
    vGeo = aGeo; vTown = aTown;
  #endif
  vec4 w = mm * vec4(p, 1.);
  vec3 rip = ripple(w.xyz);
  #ifndef TERRAIN
    #ifndef VIEWMODEL
    #ifndef BITTEN
    // Slow breathing, so even a brick wall looks alive up close.
    float sc = length(mm[1].xyz);
    rip += mat3(mm) * n * sin(uTime*1.7 + dot(p, vec3(2.1,1.7,2.6))) * .0035 * uAlive * min(sc, 3.);
    #endif
    #endif
  #endif
  #ifdef BITTEN
    vCam = inverse(mat3(mv)) * (-mv[3].xyz);
  #endif
  #ifdef VIEWMODEL
    rip = vec3(0.);
  #endif
  w.xyz += rip; vW = w.xyz;
  vN = normalize(mat3(mm) * n);
  #ifndef TERRAIN
    vR0 = normalize(mm[0].xyz); vR1 = normalize(mm[1].xyz); vR2 = normalize(mm[2].xyz);
  #endif
  gl_Position = projectionMatrix * (mv * vec4(p, 1.) + vec4(mat3(viewMatrix) * rip, 0.));
  #ifdef VIEWMODEL
    gl_Position.z = (gl_Position.z + gl_Position.w)*.1 - gl_Position.w; // hands never poke into walls
  #endif
}`;

/** Cascaded soft shadows with contact hardening, plus sky lookups. Shared with the volumetric pass. */
export const SHADOW_GLSL = /* glsl */ `
uniform highp sampler2D uShadowTex;
uniform mat4 uShadowMat[3];
uniform vec4 uShadowInfo[3];
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056,.00583715)))); }
vec2 vogel(int i, float n, float a){ float r = sqrt((float(i)+.5)/n), t = float(i)*2.39996323 + a; return r*vec2(cos(t), sin(t)); }
float shadowRaw(vec3 w, int c){
  vec3 s = (uShadowMat[c]*vec4(w,1.)).xyz;
  if(any(lessThan(s.xy, vec2(0.))) || any(greaterThan(s.xy, vec2(1.)))) return 1.;
  return s.z > texture(uShadowTex, vec2((s.x+float(c))/3., s.y)).r ? 0. : 1.;
}
float shadowAt(vec3 w, vec3 n, float dither){
  #if SHADOWS == 0
    return 1.;
  #else
  float ndl = max(dot(n, uSun), 0.);
  for(int c=0;c<3;c++){
    vec4 inf = uShadowInfo[c]; if(inf.w < .5) continue;
    vec3 q = w + n * inf.y * mix(3.2, 1.2, ndl) + uSun * inf.y;
    vec3 s = (uShadowMat[c]*vec4(q,1.)).xyz;
    vec2 e = abs(s.xy-.5);
    float edge = max(e.x, e.y);
    if(edge > .485 - dither*.03 && c < 2) continue;
    if(edge > .495 || s.z > 1.) return 1.;
    float tx = inf.y/(inf.x*2.), a = dither*6.2832;
    // Blocker search: the further the blocker, the softer the edge.
    float zb = 0., nb = 0., R0 = min(.02, 9.*tx);
    for(int i=0;i<BLOCKERS;i++){
      vec2 u = clamp(s.xy + vogel(i, float(BLOCKERS), a)*R0, vec2(.002), vec2(.998));
      float z = texture(uShadowTex, vec2((u.x+float(c))/3., u.y)).r;
      if(z < s.z){ zb += z; nb += 1.; }
    }
    if(nb < .5) return 1.;
    float gap = (s.z - zb/nb) * inf.z;
    float rad = clamp(gap*.045/(inf.x*2.), 1.1*tx, 14.*tx), lit = 0.;
    for(int i=0;i<TAPS;i++){
      vec2 u = clamp(s.xy + vogel(i, float(TAPS), a)*rad, vec2(.002), vec2(.998));
      lit += step(s.z, texture(uShadowTex, vec2((u.x+float(c))/3., u.y)).r);
    }
    lit /= float(TAPS);
    return c == 2 ? mix(lit, 1., smoothstep(.4, .495, edge)) : lit;
  }
  return 1.;
  #endif
}`;

const FRAG = /* glsl */ `
${COMMON}
precision highp sampler2DArray;
uniform sampler2D uEnv, uRefl;
uniform sampler2DArray uAlbedo, uNra;
uniform float uTile[16];
uniform mat4 uReflMat;
uniform vec4 uReflPlane, uClip;
uniform float uLayerTo[9]; uniform vec3 uLayerCol[9], uSurfCol[6];
varying vec3 vW, vN, vP;
${SHADOW_GLSL}

vec3 env(vec3 d, float rough){
  vec3 l = uEnvRot * d;
  vec2 uv = vec2(atan(l.z, l.x)/(2.*PI) + .5, asin(clamp(l.y,-1.,1.))/PI + .5);
  vec3 c = textureLod(uEnv, uv, sqrt(rough)*7.5).rgb;
  #ifdef VIEWMODEL
    c = mix(vec3(dot(c, vec3(.33))), c, .3)*1.25; // cutlery reads as silver under a blue sky
  #endif
  return c * (1. - uSpace*.8);
}
vec3 ambient(vec3 n){
  float y = dot(n, uUp);
  vec3 c = mix(uSkyHor, y > 0. ? uSkyUp : uGround, smoothstep(0., 1., abs(y)));
  return c * (1. - uSpace*.55);
}
struct Surf { vec3 col; vec3 n; float rough; float metal; float ao; float jelly; float wet; };

vec3 light(Surf s, vec3 v, float sh){
  float nv = max(dot(s.n, v), 1e-3), nl = dot(s.n, uSun);
  vec3 h = normalize(v + uSun);
  float nh = max(dot(s.n, h), 0.), vh = max(dot(v, h), 0.);
  float a = max(s.rough*s.rough, .003), a2 = a*a;
  float d = nh*nh*(a2-1.)+1.; float D = min(a2/(PI*d*d), 600.);
  float nlc = max(nl, 0.);
  float vis = .5/mix(2.*nlc*nv, nlc+nv, a);
  vec3 f0 = mix(vec3(.04), s.col, s.metal);
  vec3 F = f0 + (1.-f0)*pow(1.-vh, 5.);
  vec3 sun = uSunCol*sh;
  vec3 r = reflect(-v, s.n);
  // Analytic split-sum approximation for the environment.
  vec4 k = s.rough*vec4(-1.,-.0275,-.572,.022) + vec4(1.,.0425,1.04,-.04);
  float a004 = min(k.x*k.x, exp2(-9.28*nv))*k.x + k.y; vec2 ab = vec2(-1.04,1.04)*a004 + k.zw;
  vec3 e = env(r, s.rough);
  e = mix(e, vec3(dot(e, vec3(.3,.5,.2)))*1.1, s.metal*.6); // silver should read as silver, even under a blue sky
  e += s.metal*.1; // and stay readable against black space
  #if defined(VIEWMODEL)
  // Studio light for the cutlery: a dark band at the horizon and a bright one above it give polished metal its shape.
  float q0 = dot(r, uUp), q1 = dot(r, normalize(cross(uUp, v) + .001));
  e *= mix(1., .28 + 1.9*smoothstep(.12, .5, q0) + .75*smoothstep(-.35, -.8, q0) + .7*smoothstep(.55, .85, abs(q1)), s.metal);
  #endif
  if(uReflOn > .5 && s.rough < .45){
    float hgt = abs(dot(uReflPlane.xyz, vW) - uReflPlane.w);
    float near = smoothstep(uS*.5, uS*.08, hgt) * smoothstep(.45, .15, s.rough) * smoothstep(.72, .95, dot(s.n, uUp));
    if(near > .001){
      vec4 q = uReflMat*vec4(vW, 1.);
      vec3 tn = s.n - uUp*dot(s.n, uUp);
      vec2 uv = q.xy/q.w + (mat3(viewMatrix)*tn).xy*.22;
      e = mix(e, texture(uRefl, clamp(uv, vec2(.002), vec2(.998))).rgb, near);
    }
  }
  float occ = clamp(pow(nv + s.ao, exp2(-16.*s.rough - 1.)) - 1. + s.ao, 0., 1.);
  vec3 spec = sun*D*vis*F*nlc + e*(f0*ab.x + ab.y)*occ;
  vec3 diff = s.col*(1.-s.metal);
  if(s.jelly < .5){
    // Arcade finish on top of the PBR terms: light that carries a little past the terminator, a lacquer coat and a soft sky rim.
    float soft = max((nl+.18)/1.18, 0.); vec3 base = diff*(sun*soft/PI*2.35 + ambient(s.n)*s.ao);
    float fr = pow(1.-nv, 4.)*(1.-smoothstep(.55,.95,s.rough))*occ, a3 = .02, dd = nh*nh*(a3-1.)+1.;
    vec3 coat = ((fr > .012 ? env(r, .12)*.22*fr : vec3(0.)) + sun*nlc*min(a3/(PI*dd*dd), 14.)*.035)*(1.-s.metal)*(1.-smoothstep(.35,.7,s.rough));
    vec3 rim = uSkyUp*pow(1.-nv, 3.)*(.18+.3*max(dot(s.n,uUp),0.))*s.ao*(1.-uSpace);
    return base + spec + coat + s.col*rim;
  }

  // Jelly: light wraps around, bleeds through from behind and refracts the sky.
  float wrap = max((nl+.65)/1.65, 0.);
  float back = pow(max(dot(v, -normalize(uSun - s.n*.35)), 0.), 3.);
  vec3 inner = refract(-v, s.n, .74);
  vec3 bend = inner + (texture(uNoise, vW/uS*.9 + inner*.12).rgb - .5)*.5;
  vec3 through = env(normalize(mix(bend, uUp, .35)), .35);
  vec3 deep = s.col*s.col*.75 + s.col*.25;
  float edge = pow(1.-nv, 2.);
  vec3 c = deep*(sun*wrap*.52*mix(.45,1.,sh) + ambient(s.n)*(.35+.65*s.ao));
  c += s.col*through*(.3 + .4*edge)*s.ao;
  c += s.col*sun*back*.9;
  c += s.col*uSunCol*.05;
  return c + spec*1.35;
}

// Lumpy, slightly moving jelly normal with tiny bubbles suspended inside.
vec3 jellyNormal(vec3 n, vec3 p, float sc){
  vec3 q = p/sc;
  vec3 a = texture(uNoise, q*.33 + vec3(0., uTime*.012*uAlive, 0.)).rgb - .5;
  vec3 b = texture(uNoise, q*1.1 - vec3(uTime*.02*uAlive)).brg - .5;
  return normalize(n + a*.42 + b*.16);
}
vec3 jellyColor(vec3 c, vec3 p, vec3 v, float sc){
  vec3 q = (p - v*sc*.10)/sc;
  float lump = texture(uNoise, q*.45).r, bub = texture(uNoise, q*2.1 + 3.).a;
  c *= .72 + lump*.6;
  return c + smoothstep(.80,.9,bub)*.22;
}
vec3 fogged(vec3 c, vec3 w){
  vec3 d = w - cameraPosition; float l = length(d); d /= l;
  float f = (1.-exp(-pow(l*uFog, 1.25)))*(1.-uSpace*.92);
  if(f < .012) return c;
  f = (f-.012)/.988;
  vec3 fc = env(normalize(d + uUp*(.12 - dot(d,uUp)*.9)), .5)*.85 + uSunCol*pow(max(dot(d,uSun),0.), 8.)*.10*(1.-uSpace);
  return mix(c, fc, f);
}
void sampleLayer(float layer, vec2 uv, vec2 dx, vec2 dy, out vec4 al, out vec4 nr){
  al = textureGrad(uAlbedo, vec3(uv, layer), dx, dy); nr = textureGrad(uNra, vec3(uv, layer), dx, dy);
}

#ifdef TERRAIN
varying vec4 vGeo; varying vec2 vTown; // vGeo: carved depth, height above sea, moisture, town mask

vec3 gP, gDx, gDy; int gAx; float gDist;
void terr(float layer, out vec3 al, out vec4 nr){
  // Tile size grows with viewing distance, so the ground has detail at every scale from ant to planet.
  float lv = max(0., log2(max(gDist, 1.)/22.)/1.585), k = floor(lv), fr = smoothstep(.65, 1., lv-k);
  float t = uTile[int(layer)]*pow(3., k);
  vec2 uv = gAx==0 ? gP.zy : gAx==1 ? gP.xz : gP.xy, dx = gAx==0 ? gDx.zy : gAx==1 ? gDx.xz : gDx.xy, dy = gAx==0 ? gDy.zy : gAx==1 ? gDy.xz : gDy.xy;
  vec4 a, n; sampleLayer(layer, uv/t, dx/t, dy/t, a, n);
  if(fr > 0.){ vec4 a2, n2; t *= 3.; sampleLayer(layer, uv/t, dx/t, dy/t, a2, n2); a = mix(a,a2,fr); n = mix(n,n2,fr); }
  al = a.rgb; nr = n;
}
float lineMask(float x, float w){ float aa = fwidth(x)*.75 + .004; return 1. - smoothstep(w-aa, w+aa, abs(x)); }
#else
varying vec4 vMat; varying vec3 vCol, vNL; flat varying vec3 vR0, vR1, vR2;
#endif

#ifdef BITTEN
varying vec3 vCam;
uniform vec4 uBites[${MAX_BITES}]; uniform int uBiteN;
uniform vec4 uPrimA[${MAX_PRIMS}], uPrimB[${MAX_PRIMS}]; uniform int uPrimN;
uniform float uInside, uScale; uniform vec3 uFlav;
uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix;
float solid(vec3 p){
  float d = 1e9;
  for(int i=0;i<uPrimN;i++){
    vec3 q = p - uPrimA[i].xyz, h = uPrimB[i].xyz; float t = uPrimA[i].w, e;
    if(t < .5){ vec3 a = abs(q)-h; e = length(max(a,0.)) + min(max(a.x,max(a.y,a.z)),0.); }
    else if(t < 1.5){ float f = clamp((q.y+h.y)/(2.*h.y),0.,1.); vec2 a = vec2(length(q.xz)-mix(h.x,h.z,f), abs(q.y)-h.y); e = min(max(a.x,a.y),0.) + length(max(a,0.)); }
    else if(t < 2.5){ float k = length(q/h); e = (k-1.)*min(h.x,min(h.y,h.z)); }
    else { float f = (q.y+h.y)/(2.*h.y); vec2 n = normalize(vec2(2.*h.y, h.x)); e = max(max(-q.y-h.y, abs(q.z)-h.z), dot(vec2(abs(q.x), q.y+h.y) - vec2(h.x,0.), n)); }
    d = min(d, e);
  }
  return d;
}
#endif

void main(){
  if(uClip.w < .5 && dot(uClip.xyz, vW) < uReflPlane.w) discard;
  vec3 v = normalize(cameraPosition - vW), n = normalize(vN);
  float dith = ign(gl_FragCoord.xy);
  vec3 world = vW;
  Surf s; s.jelly = 0.; s.metal = 0.; s.wet = 0.;

#ifdef TERRAIN
  vec3 up = normalize(vW); gDist = length(cameraPosition - vW);
  float depth = vGeo.x, hgt = vGeo.y, town = vGeo.w;
  float nse = texture(uNoise, vW*.013).r, nse2 = texture(uNoise, vW*.11).g;
  float slope = dot(n, up);
  // 0 sea, 1 sand, 2 grass, 3 town, 4 rock, 5 snow
  float sea = 1.-smoothstep(.02,.16,hgt);
  float skin = .006*uS + .002;
  if(depth > skin){
    int bio = sea > .5 ? 0 : town > .5 ? 3 : hgt < 4.+nse*3. ? 1 : hgt > 112.+nse*50. ? 5 : hgt > 62.+nse*40. ? 4 : 2;
    float wob = (nse2-.5)*.22 + (texture(uNoise, vW/uS*.12).r-.5)*.12, dd = depth*(1.+wob);
    int li = 8; for(int i=0;i<9;i++) if(dd < uLayerTo[i]){ li = i; break; }
    vec3 c = li==0 ? uSurfCol[bio] : uLayerCol[li];
    // Glossy marbling between the layers.
    float band = li < 8 ? smoothstep(.93, 1., dd/uLayerTo[li]) : 0.;
    vec3 nx = li < 8 ? uLayerCol[li+1] : c;
    c = mix(c, nx, band*.8);
    float sc = uS*.55;
    s.col = jellyColor(c, vW, v, sc); s.n = jellyNormal(n, vW, sc);
    s.rough = .10; s.ao = mix(1., .62, smoothstep(.0, 1.2, depth/uS)*(1.-max(slope,0.)*.5)); s.jelly = 1.;
    float rim = smoothstep(skin*4., skin, depth); s.col *= 1.-rim*.35;
    vec3 col = light(s, v, shadowAt(vW, n, dith));
    if(li >= 7) col += s.col*(li==8 ? .55 : .22);
    gl_FragColor = vec4(fogged(col, vW), 1.); return;
  }
  vec3 w3 = pow(abs(up), vec3(6.)); w3 /= w3.x+w3.y+w3.z;
  gAx = dith < w3.x ? 0 : dith < w3.x+w3.y ? 1 : 2;
  vec3 warp = (texture(uNoise, vW*.35 + vec3(uTime*.03)).rgb-.5)*.05*uAlive;
  gP = vW + warp*smoothstep(60.,10.,gDist); gDx = dFdx(vW); gDy = dFdy(vW);

  // Pick the two strongest ground types and blend them by noise.
  float sand = (1.-smoothstep(2.+nse*4., 4.+nse*5., hgt))*(1.-sea);
  float snow = smoothstep(105.+nse*40., 118.+nse*40., hgt)*smoothstep(.55,.75,slope);
  float rock = max(smoothstep(.86,.74,slope+nse2*.08), smoothstep(60.,90.,hgt+nse*30.))*(1.-snow)*(1.-sea);
  float dirt = smoothstep(.60,.70,nse2+vGeo.z*-.25)*.8;
  float la = 3., lb = 15., mx = dirt;
  if(rock > .01){ lb = 4.; mx = rock; } if(snow > .01){ la = rock > .5 ? 4. : 3.; lb = 12.; mx = snow; }
  if(sand > .01){ lb = 5.; mx = sand; } if(sea > .01){ la = 5.; lb = 13.; mx = sea; }
  vec3 mark = vec3(0.); float markA = 0., wet = 0.;
  if(town > .5){
    vec2 g = abs(fract(vTown/60.+.5)-.5)*60.; // distance to the nearest street centre line
    float rd = min(g.x, g.y); mx = 0.; la = 3.;
    if(rd < 8.2){
      la = rd < 5. ? 14. : 1.;
      bool xs = g.y < g.x; float along = xs ? vTown.x : vTown.y, off = xs ? g.y : g.x, cross_ = xs ? g.x : g.y;
      vec3 W = vec3(.72,.72,.68);
      if(rd < 5.){
        if(cross_ > 9.5){
          float dash = step(.5, fract(along/6.));
          markA = lineMask(off, .07)*dash; mark = vec3(.8,.55,.08);
          markA = max(markA, lineMask(off-4.55, .05));  if(off > 2.) mark = W;
        } else if(cross_ > 5.6 && cross_ < 8.6){
          markA = step(.5, fract(off/1.1+.25)); mark = W; // zebra crossing
        }
        markA *= .55 + .45*smoothstep(.35,.55,nse2);
        wet = smoothstep(.60,.68, texture(uNoise, vW*.043+.3).r + (texture(uNoise, vW*.21).r-.5)*.25);
      } else { mark = vec3(.55,.54,.5); markA = lineMask(rd-5.12, .12)*.8; }
    }
  }
  vec3 al; vec4 nr; terr(la, al, nr);
  if(mx > .02){ vec3 a2; vec4 n2; terr(lb, a2, n2); float b = clamp(mx*1.6-.3 + (nr.a-n2.a)*-.5*step(mx,.98), 0., 1.); al = mix(al,a2,b); nr = mix(nr,n2,b); }
  if(la == 3.) al *= mix(vec3(1.35,1.02,.7), vec3(.8,.98,1.0), clamp(vGeo.z*.8+.5 + (nse-.5)*.5,0.,1.));
  if(sea > .01) al = mix(al, mix(al, uSurfCol[0]*.32 + al*.3, .7), sea);
  al = mix(al, mark, markA);
  vec2 tn = nr.xy*2.-1.; vec3 bump = gAx==0 ? vec3(0.,tn.y,tn.x) : gAx==1 ? vec3(tn.x,0.,tn.y) : vec3(tn.x,tn.y,0.);
  s.wet = max(wet, sea);
  if(sea > .3){ // slow jelly waves
    vec3 wv = texture(uNoise, vW*.055 + vec3(uTime*.02)).rgb - .5 + (texture(uNoise, vW*.3 - vec3(uTime*.05)).rgb-.5)*.4;
    bump = bump*.35 + wv*.35;
  }
  float ns = mix(1., .06, wet)*(sea > .3 ? .5 : 1.);
  s.n = normalize(n + (bump - n*dot(bump,n))*ns);
  s.col = al*mix(1., .55, wet); s.rough = mix(nr.b, .035, wet); s.ao = mix(nr.a, 1., wet);
  if(sea > .5) s.rough = .06 + nr.b*.2 + smoothstep(200., 2000., gDist)*.25;
  s.jelly = 0.;
  gl_FragColor = vec4(fogged(light(s, v, shadowAt(vW, n, dith)), vW), 1.);
#else

  #ifdef BITTEN
    bool ff = gl_FrontFacing;
    if(!ff && uInside < .5) discard;
    gl_FragDepth = gl_FragCoord.z;
    vec3 rd = normalize(vP - vCam), ro = ff ? vP : vCam;
    float t = 0.; int hit = -1;
    for(int k=0;k<14;k++){
      float best = t;
      for(int i=0;i<uBiteN;i++){
        vec4 b = uBites[i]; vec3 oc = ro + rd*t - b.xyz; float c = dot(oc,oc) - b.w*b.w;
        if(c < -1e-4*b.w*b.w){ float q = dot(oc,rd), e = t - q + sqrt(q*q-c); if(e > best){ best = e; hit = i; } }
      }
      if(best <= t + 1e-5) break; t = best;
    }
    if(hit < 0 && !ff) discard;
    if(hit >= 0){
      vec3 p = ro + rd*t; float sd = solid(p);
      if(sd > 0.) discard;
      vec3 ln = normalize(uBites[hit].xyz - p);
      vec4 clip = projectionMatrix*(modelViewMatrix*vec4(p,1.));
      gl_FragDepth = clamp(clip.z/clip.w*.5+.5, 0., 1.);
      world = (modelMatrix*vec4(p,1.)).xyz;
      vec3 wn = normalize(mat3(modelMatrix)*ln);
      float sc = uBites[hit].w*uScale*1.5, sk = .035*uBites[hit].w;
      s.n = jellyNormal(wn, world, sc); s.col = jellyColor(uFlav, world, v, sc);
      s.rough = .09; s.jelly = 1.; s.ao = mix(1., .6, clamp(-sd/(uBites[hit].w*2.), 0., 1.));
      s.col *= mix(.55, 1., smoothstep(0., sk*2., -sd)); // darker rind just under the skin
      gl_FragColor = vec4(fogged(light(s, v, shadowAt(world, wn, dith)), world), 1.); return;
    }
  #endif

  #ifdef JELLY
    float sc = max(length(vP)*1.2, .02) + JELLY;
    s.col = jellyColor(vCol, vP, v, sc*1.2); s.n = jellyNormal(n, vP, sc*1.2); s.rough = .08; s.ao = 1.; s.jelly = 1.;
    #ifdef VIEWMODEL
      gl_FragColor = vec4(light(s, v, .85), 1.);
    #else
      gl_FragColor = vec4(fogged(light(s, v, shadowAt(vW, n, dith)), vW), 1.);
    #endif
  #else
    // Box projected PBR maps in object space.
    float layer = floor(vMat.x + .5);
    vec3 an = abs(normalize(vNL)); an = pow(an, vec3(8.)); an /= an.x+an.y+an.z;
    int ax = dith < an.x ? 0 : dith < an.x+an.y ? 1 : 2;
    vec3 q = vP, dx = dFdx(vP), dy = dFdy(vP);
    if(length(cameraPosition - vW) < uS*14.) q += (texture(uNoise, vP*.5 + vec3(uTime*.04)).rgb - .5)*.03*uAlive;
    float t0 = uTile[int(layer)];
    vec2 uv = ax==0 ? q.zy : ax==1 ? q.xz : q.xy, ux = ax==0 ? dx.zy : ax==1 ? dx.xz : dx.xy, uy = ax==0 ? dy.zy : ax==1 ? dy.xz : dy.xy;
    vec4 al, nr; sampleLayer(layer, uv/t0, ux/t0, uy/t0, al, nr);
    vec3 L0 = normalize(vNL); vec2 tn = nr.xy*2.-1.;
    vec3 bump = ax==0 ? vec3(0.,tn.y,tn.x) : ax==1 ? vec3(tn.x,0.,tn.y) : vec3(tn.x,tn.y,0.);
    vec3 wb = vR0*bump.x + vR1*bump.y + vR2*bump.z;
    s.n = normalize(n + (wb - n*dot(wb,n)));
    s.col = mix(al.rgb, al.rgb*vCol, al.a); s.col = max(mix(vec3(dot(s.col, vec3(.3,.59,.11))), s.col, 1.16), 0.);
    s.rough = clamp(nr.b*vMat.y*2., .03, 1.); s.metal = vMat.z; s.ao = nr.a;
    #ifdef VIEWMODEL
      gl_FragColor = vec4(light(s, v, .8), 1.);
    #else
      gl_FragColor = vec4(fogged(light(s, v, shadowAt(vW, n, dith)), vW), 1.);
    #endif
  #endif
#endif
}`;

const DEPTH_FRAG = /* glsl */ `
varying vec3 vP;
#ifdef BITTEN
uniform vec4 uBites[${MAX_BITES}]; uniform int uBiteN;
#endif
void main(){
  #ifdef BITTEN
    for(int i=0;i<uBiteN;i++) if(distance(vP, uBites[i].xyz) < uBites[i].w) discard;
  #endif
  gl_FragColor = vec4(1.);
}`;

const quality = { SHADOWS: 1, BLOCKERS: 6, TAPS: 10 };
const all = new Set();
export function setShadowQuality(q) {
  quality.SHADOWS = q > 0 ? 1 : 0;
  quality.BLOCKERS = [4, 4, 5, 6, 9][q]; quality.TAPS = [4, 5, 8, 12, 20][q];
  for (const m of all) { Object.assign(m.defines, quality); m.needsUpdate = true; }
}

export function makeMaterial(defines = {}, extra = {}, opts = {}) {
  const m = new THREE.ShaderMaterial({
    defines: { ...quality, ...defines },
    uniforms: { ...U, uTint: { value: new THREE.Color(1, 1, 1) }, ...extra },
    vertexShader: VERT, fragmentShader: FRAG, vertexColors: !('TERRAIN' in defines), ...opts,
  });
  all.add(m);
  m.addEventListener('dispose', () => all.delete(m));
  return m;
}
export function makeDepthMaterial(defines = {}, extra = {}, opts = {}) {
  return new THREE.ShaderMaterial({
    defines, uniforms: { ...U, uTint: { value: new THREE.Color(1, 1, 1) }, ...extra },
    vertexShader: VERT, fragmentShader: DEPTH_FRAG, colorWrite: false, vertexColors: !('TERRAIN' in defines), side: THREE.DoubleSide, ...opts,
  });
}

/** Per-object uniforms for something with bites taken out of it. Shares its compiled program with all the others. */
export function makeBittenMaterials(prims, flavour, tint) {
  const blank = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  const own = {
    uBites: { value: blank(MAX_BITES) }, uBiteN: { value: 0 },
    uPrimA: { value: blank(MAX_PRIMS) }, uPrimB: { value: blank(MAX_PRIMS) }, uPrimN: { value: prims.length },
    uInside: { value: 0 }, uScale: { value: 1 }, uFlav: { value: lin(FLAVOURS[flavour].color) },
    uTint: { value: tint || new THREE.Color(1, 1, 1) },
  };
  prims.forEach((p, i) => { own.uPrimA.value[i].set(p.x, p.y, p.z, p.t); own.uPrimB.value[i].set(p.hx, p.hy, p.hz, 0); });
  return { own, main: makeMaterial({ BITTEN: 1 }, own, { side: THREE.DoubleSide }), depth: makeDepthMaterial({ BITTEN: 1 }, own) };
}
