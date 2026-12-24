import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { NOISE, WORLD_FX } from './cinematic';

/**
 * Everything between the 3D scene and the screen: contact shadows, street reflections, sun rays, glow and the film grade.
 *
 * The scene is drawn once, at whatever size the computer can keep smooth. The soft effects are worked out at a half or a
 * quarter of that from the colour and depth already drawn, and one last pass puts it all together at the screen's own
 * size. That is why it costs a fraction of a stack of full-size passes while showing the same things.
 */
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/** What a cut in the depth reads as: the sky. */
const FAR = 9000;

const VIEW = `
  uniform sampler2D tZ; uniform vec2 uTan;
  vec3 viewAt(vec2 uv, float z){ return vec3((uv * 2. - 1.) * uTan * z, -z); }
  vec3 fetchP(ivec2 q){ ivec2 s = textureSize(tZ, 0); q = clamp(q, ivec2(0), s - 1); return viewAt((vec2(q) + .5) / vec2(s), texelFetch(tZ, q, 0).x); }
  // The nearer neighbour on each side, so edges do not get a slanted normal
  vec3 normalAt(ivec2 q, vec3 p){
    vec3 l = p - fetchP(q - ivec2(1, 0)), r = fetchP(q + ivec2(1, 0)) - p, d = p - fetchP(q - ivec2(0, 1)), u = fetchP(q + ivec2(0, 1)) - p;
    return normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
  }`;

const DEPTH = `
  uniform highp sampler2D tDepth; uniform vec2 uNearFar; varying vec2 vUv;
  // One exact pixel of each four: the middle falls between them, and rounding either way draws stripes on flat ground
  void main(){ float d = texelFetch(tDepth, min(ivec2(gl_FragCoord.xy) * 2, textureSize(tDepth, 0) - 1), 0).x; float z = uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); gl_FragColor = vec4(d >= .999999 ? ${FAR}. : z, 0., 0., 1.); }`;

const CONTACT = `
  ${VIEW} uniform float uPix, uR; varying vec2 vUv;
  #define R uR
  void main(){
    ivec2 q = ivec2(gl_FragCoord.xy); vec3 p = fetchP(q); float z = -p.z;
    if (z > 95.) { gl_FragColor = vec4(1.); return; }
    vec3 n = normalAt(q, p);
    // Sixteen turns laid out in a 4x4 tile, so averaging one tile afterwards leaves no grain at all
    int bx = q.x & 3, by = q.y & 3, bz = bx ^ by; float spin = float((bz & 1) * 8 + (by & 1) * 4 + (bz >> 1) * 2 + (by >> 1)) / 16. * 6.2831853;
    float reach = clamp(R * uPix / z, 3., 90.), sum = 0.;
    for (int i = 0; i < 11; i++) {
      float a = (float(i) + .5) / 11., t = a * 6.2831853 * 3. + spin;
      vec3 v = fetchP(q + ivec2(vec2(cos(t), sin(t)) * a * reach)) - p;
      float vv = dot(v, v), f = max(R * R - vv, 0.);
      sum += f * f * f * max((dot(v, n) - .02 - z * .0012) / (vv + .02), 0.);
    }
    float ao = max(0., 1. - sum * 5.4 / (pow(R, 6.) * 11.));
    gl_FragColor = vec4(mix(ao, 1., smoothstep(55., 95., z)), 0., 0., 1.);
  }`;

const SOFTEN = `
  uniform sampler2D tAo, tZ; varying vec2 vUv;
  void main(){
    ivec2 q = ivec2(gl_FragCoord.xy), s = textureSize(tZ, 0) - 1; float z = texelFetch(tZ, q, 0).x, sum = 0., w = 0.;
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
      ivec2 k = clamp(q + ivec2(x, y), ivec2(0), s); float g = max(0., 1. - abs(texelFetch(tZ, k, 0).x - z) / (.12 + z * .02));
      sum += texelFetch(tAo, k, 0).x * g; w += g;
    }
    gl_FragColor = vec4(sum / max(w, .0001), 0., 0., 1.);
  }`;

/** Real reflections in streets and water, only for flat ground. rgb is light to add, a is how much of the ground it hides. */
const MIRROR = `
  uniform sampler2D tScene; ${VIEW} uniform mat4 uView, uInvView, uProj; uniform float uTime, uDamp, uWet, uNight, uSnow; varying vec2 vUv;
  ${NOISE}
  void main(){
    gl_FragColor = vec4(0.);
    ivec2 q = ivec2(gl_FragCoord.xy); vec3 vp = fetchP(q);
    if (-vp.z > 1500.) return;
    vec3 p = (uInvView * vec4(vp, 1.)).xyz;
    bool water = p.z > 176.4 && p.y < .12;
    if (p.y > .42 || p.y < -.2 || p.z < -1955. || p.x > 1990.) return;
    vec3 cam = uInvView[3].xyz; float dist = distance(p, cam);
    if (dist > (water ? 1400. : 240.)) return;
    if (!water || dist < 200.) { vec3 n = mat3(uInvView) * normalAt(q, vp); if (n.y < .93) return; }
    vec3 base = texture2D(tScene, vUv).rgb;
    float gloss; vec2 rip;
    if (water) {
      rip = (vec2(cfN(p.xz * .7 + uTime * vec2(.5, .35)), cfN(p.zx * .8 - uTime * vec2(.42, .3))) - .5) * .11 + (vec2(cfN(p.xz * 2.6 - uTime), cfN(p.zx * 2.3 + uTime)) - .5) * .07;
      gloss = .85;
    } else {
      // Not grass or sand: only grey ground shines
      float hi = max(base.r, max(base.g, base.b)), green = base.g - max(base.r, base.b);
      float park = step(-228., p.x) * step(p.x, -60.) * step(89., p.z), beach = step(250., p.x) * step(p.x, 396.) * step(88., p.z);
      float puddle = smoothstep(.5 - uWet * .22, .72 - uWet * .2, cfN(p.xz * .16) * .65 + cfN(p.xz * .55 + 9.) * .35);
      float road = smoothstep(.16, .1, p.y);
      gloss = mix(.18, .38, road) * uDamp + puddle * mix(.14, .56, road) * uDamp;
      gloss = min(gloss + uWet * .34, .96) * (1. - park) * (1. - beach) * (1. - smoothstep(.0, .06 * hi + .004, green)) * (1. - uSnow * mix(.96, .45, road)); // snow does not shine
      gloss *= 1. - smoothstep(160., 250., dist);
      rip = (vec2(cfN(p.xz * 9.), cfN(p.zx * 9. + 4.)) - .5) * mix(.02, .005, puddle);
    }
    if (gloss < .02) return;
    vec3 V = normalize(p - cam), R = reflect(V, normalize(vec3(rip.x, 1., rip.y))); R.y = max(R.y, .004);
    float fres = mix(water ? .06 : .12, 1., pow(1. - clamp(-V.y, 0., 1.), water ? 4. : 2.8));
    if (fres * gloss < .018) return; // looking straight down at dry ground: nothing worth drawing
    vec3 r = mat3(uView) * R; vec4 c0 = uProj * vec4(vp, 1.), cd = uProj * vec4(r, 0.);
    float jit = cfH(gl_FragCoord.xy + fract(uTime) * 61.), st = .26 + dist * .02, t = st * (.4 + jit * .9), prev = 0., hit = 0.; vec2 huv = vec2(0.);
    for (int i = 0; i < 18; i++) {
      vec4 c = c0 + cd * t;
      if (c.w <= 0.) break;
      vec2 uv = c.xy / c.w * .5 + .5;
      if (uv.x < 0. || uv.x > 1. || uv.y > 1. || uv.y < 0.) break;
      float sz = texture2D(tZ, uv).x, gap = c.w - sz;
      if (sz < ${FAR - 1}. && gap > 0. && gap < st * 1.8 + t * .1) {
        float a = prev, b = t;
        for (int k = 0; k < 4; k++) { float m = (a + b) * .5; vec4 e = c0 + cd * m; vec2 u2 = e.xy / e.w * .5 + .5; if (e.w > texture2D(tZ, u2).x) { b = m; uv = u2; } else a = m; }
        huv = uv; hit = 1.; break;
      }
      prev = t; st *= 1.29; t += st;
    }
    if (hit < .5) return;
    // Rough ground smears a reflection downwards, the way neon runs in wet asphalt
    vec3 refl = vec3(0.); float sm = .0039 + min(t, 60.) * .00018, w = 0.;
    for (int i = -2; i <= 2; i++) { vec2 o = vec2(float(i) * .12, float(i) + jit - .5) * sm; float k = 1. - abs(float(i)) * .22; refl += min(texture2D(tScene, clamp(huv + o, .001, .999)).rgb, vec3(5.5)) * k; w += k; }
    refl /= w;
    vec2 e = smoothstep(vec2(0.), vec2(.09, .06), huv) * smoothstep(vec2(0.), vec2(.09, .06), 1. - huv);
    float f = fres * gloss * e.x * e.y;
    // Bright things (neon, lamps, sky-lit glass) always show; dark ones darken the sheen a little
    gl_FragColor = vec4(refl * f * (1.1 + uNight * .68), f * .78);
  }`;

/** First step down for the glow. The cap stops low sun mirrored in the paving from whiting out half the screen. */
export const GLOW_CAP = 1.1;
const BRIGHT = `
  uniform sampler2D tScene, tMirror; uniform vec2 uPx; varying vec2 vUv;
  vec3 pick(vec2 o){ vec2 uv = vUv + o * uPx; vec4 m = texture2D(tMirror, uv); vec3 c = min(texture2D(tScene, uv).rgb * (1. - m.a) + m.rgb, vec3(40.)); float v = dot(c, vec3(.299, .587, .114)); return c * min(1., ${GLOW_CAP.toFixed(2)} / max(v, .0001)) * smoothstep(1., 1.01, v); }
  void main(){ gl_FragColor = vec4((pick(vec2(-1., -1.)) + pick(vec2(1., -1.)) + pick(vec2(-1., 1.)) + pick(vec2(1., 1.))) * .25, 1.); }`;
const DOWN = `
  uniform sampler2D tIn; uniform vec2 uPx; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tIn, vUv).rgb * 4.; for (int i = 0; i < 4; i++) c += texture2D(tIn, vUv + (vec2(i & 1, i >> 1) * 2. - 1.) * uPx).rgb; gl_FragColor = vec4(c / 8., 1.); }`;
const UP = `
  uniform sampler2D tIn; uniform vec2 uPx; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tIn, vUv).rgb * 4.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) if (i != 0 || j != 0) c += texture2D(tIn, vUv + vec2(i, j) * uPx).rgb * (i == 0 || j == 0 ? 2. : 1.); gl_FragColor = vec4(c / 16., 1.); }`;

const RAYS = `
  uniform sampler2D tScene; uniform vec2 uSun; uniform float uAspect; varying vec2 vUv;
  void main(){
    vec2 d = (uSun - vUv) / 22. * .9, p = vUv + d * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    float acc = 0., w = 1.;
    for (int i = 0; i < 22; i++) {
      vec2 sp = clamp(p, .001, .999);
      acc += max(0., dot(min(texture2D(tScene, sp).rgb, vec3(6.)), vec3(.3, .5, .2)) - .75) * smoothstep(.42, .0, length((sp - uSun) * vec2(uAspect, 1.))) * w;
      w *= .946; p += d;
    }
    gl_FragColor = vec4(min(acc / 22., 1.2), 0., 0., 1.);
  }`;

const FINAL = `
  uniform sampler2D tScene, tDepth, tZ, tAo, tMirror, tGlow, tRays;
  uniform vec2 uNearFar, uScenePx; uniform vec3 uRayCol; uniform float uRays, uGlow, uAoK, uMirrorK, uSharp, uTime, uNight, uFaint, uThrob; varying vec2 vUv;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main(){
    vec2 c = vUv - .5; float r2 = dot(c, c); vec2 off = c * r2 * (.0043 + uFaint * (.022 + .03 * uThrob));
    vec3 mid = texture2D(tScene, vUv).rgb, col = vec3(texture2D(tScene, vUv + off).r, mid.g, texture2D(tScene, vUv - off).b);
    if (uSharp > .01) {
      // Drawn smaller than the screen: bring edges back without ringing
      vec3 n = texture2D(tScene, vUv + vec2(0., uScenePx.y)).rgb, s = texture2D(tScene, vUv - vec2(0., uScenePx.y)).rgb, e = texture2D(tScene, vUv + vec2(uScenePx.x, 0.)).rgb, w = texture2D(tScene, vUv - vec2(uScenePx.x, 0.)).rgb;
      vec3 lo = min(mid, min(min(n, s), min(e, w))), hi = max(mid, max(max(n, s), max(e, w)));
      col += clamp(mid + (mid * 4. - n - s - e - w) * uSharp, lo, hi) - mid;
    }
    if (uAoK + uMirrorK > .01) {
      // The soft effects are half size: take them from whichever neighbours are at this pixel's own distance
      float d = texture2D(tDepth, vUv).x, z = uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x));
      vec2 sz = vec2(textureSize(tZ, 0)), g = vUv * sz - .5; ivec2 b = ivec2(floor(g)), top = ivec2(sz) - 1; vec2 f = fract(g);
      float ao = 0., ws = 0.; vec4 m = vec4(0.);
      for (int i = 0; i < 4; i++) {
        ivec2 o = ivec2(i & 1, i >> 1), q = clamp(b + o, ivec2(0), top);
        float w = (o.x == 1 ? f.x : 1. - f.x) * (o.y == 1 ? f.y : 1. - f.y) + .001; w /= .002 + abs(texelFetch(tZ, q, 0).x - z) / z;
        ao += texelFetch(tAo, q, 0).x * w; m += texelFetch(tMirror, q, 0) * w; ws += w;
      }
      col *= mix(1., ao / ws, uAoK); m *= uMirrorK / ws; col = col * (1. - m.a) + m.rgb;
    }
    if (uRays > .01) col += uRayCol * texture2D(tRays, vUv).x * uRays;
    if (uGlow > .001) col += texture2D(tGlow, vUv).rgb * uGlow;
    // Film grade: cool violet shadows, warm coral-gold highlights
    float l = dot(col, vec3(.2126, .7152, .0722));
    col *= mix(mix(vec3(.93, 1.01, 1.07), vec3(.94, .95, 1.1), uNight), mix(vec3(1.07, 1., .93), vec3(1.06, .98, 1.04), uNight), smoothstep(.02, .58, l));
    col = max(mix(vec3(dot(col, vec3(.2126, .7152, .0722))), col, 1.2), 0.); col = pow(col / .18, vec3(1.05)) * .18;
    col *= 1. - .28 * smoothstep(.22, .88, r2 * 2.1);
    if (uFaint > .003) {
      float g = dot(col, vec3(.2126, .7152, .0722)), k = uFaint * uFaint * (3. - 2. * uFaint);
      col = mix(col, vec3(g) * vec3(1.03, .97, .95), k * .85);
      col *= mix(1., 1. - smoothstep(.5 - .42 * k - .06 * uThrob, 1.35 - .5 * k, sqrt(r2) * 1.42), min(1., uFaint * 1.25)) * (1. - .4 * k);
    }
    col += (hash(vUv * 1700. + fract(uTime)) - .5) * .011 * (.22 + sqrt(max(l, 0.)));
    gl_FragColor = vec4(max(col, 0.), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

type U = Record<string, THREE.IUniform>;
const mat = (fragmentShader: string, uniforms: U, extra: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
const target = (type: THREE.TextureDataType, format: THREE.PixelFormat, soft = true): THREE.WebGLRenderTarget => {
  const f = soft ? THREE.LinearFilter : THREE.NearestFilter;
  return new THREE.WebGLRenderTarget(4, 4, { type, format, minFilter: f, magFilter: f, depthBuffer: false });
};

const LEVELS = 5;

export class Picture {
  /** Contact shadows, street reflections and glow. The sharing-out of work can switch the dearer ones off. */
  contact = true;
  mirror = true;
  glow = 0.36;
  rays = 0;
  /** Badly hurt: colour goes first, then the edges. And the beat of a heart in it. */
  faint = 0;
  throb = 0;
  readonly sun = new THREE.Vector2(0.5, 0.5);
  readonly rayColor = new THREE.Color('#ffc890');

  readonly scene3d: THREE.WebGLRenderTarget;
  private z = target(THREE.FloatType, THREE.RedFormat, false);
  private aoRaw = target(THREE.UnsignedByteType, THREE.RedFormat, false);
  private ao = target(THREE.UnsignedByteType, THREE.RedFormat, false);
  private refl = target(THREE.HalfFloatType, THREE.RGBAFormat);
  private ray = target(THREE.HalfFloatType, THREE.RedFormat);
  private mips = Array.from({ length: LEVELS }, () => target(THREE.HalfFloatType, THREE.RGBAFormat));
  private none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  private quad = new FullScreenQuad();
  private tan = new THREE.Vector2();
  private nearFar = new THREE.Vector2();
  private mDepth: THREE.ShaderMaterial;
  private mContact: THREE.ShaderMaterial;
  private mSoften: THREE.ShaderMaterial;
  private mMirror: THREE.ShaderMaterial;
  private mBright: THREE.ShaderMaterial;
  private mDown = mat(DOWN, { tIn: { value: null }, uPx: { value: new THREE.Vector2() } });
  private mUp = mat(UP, { tIn: { value: null }, uPx: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
  private mRays: THREE.ShaderMaterial;
  private mFinal: THREE.ShaderMaterial;
  private w = 0;
  private h = 0;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    this.none.needsUpdate = true;
    this.scene3d = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4) });
    const s = { value: this.scene3d.texture }, d = { value: this.scene3d.depthTexture }, z = { value: this.z.texture }, tan = { value: this.tan }, nf = { value: this.nearFar };
    this.mDepth = mat(DEPTH, { tDepth: d, uNearFar: nf });
    this.mContact = mat(CONTACT, { tZ: z, uTan: tan, uPix: { value: 1 }, uR: { value: 1.9 } });
    this.mSoften = mat(SOFTEN, { tZ: z, tAo: { value: this.aoRaw.texture } });
    this.mMirror = mat(MIRROR, { tScene: s, tZ: z, uTan: tan, uView: { value: camera.matrixWorldInverse }, uInvView: { value: camera.matrixWorld }, uProj: { value: camera.projectionMatrix }, uSnow: WORLD_FX.uSnow, uTime: WORLD_FX.uTime, uDamp: WORLD_FX.uDamp, uWet: WORLD_FX.uWet, uNight: WORLD_FX.uNight });
    this.mBright = mat(BRIGHT, { tScene: s, tMirror: { value: this.none }, uPx: { value: new THREE.Vector2() } });
    this.mRays = mat(RAYS, { tScene: s, uSun: { value: this.sun }, uAspect: { value: 1.7 } });
    this.mFinal = mat(FINAL, {
      uFaint: { value: 0 }, uThrob: { value: 0 },
      tScene: s, tDepth: d, tZ: z, tAo: { value: this.ao.texture }, tMirror: { value: this.refl.texture }, tGlow: { value: this.mips[0].texture }, tRays: { value: this.ray.texture },
      uNearFar: nf, uScenePx: { value: new THREE.Vector2() }, uRayCol: { value: this.rayColor }, uRays: { value: 0 }, uGlow: { value: 0 }, uAoK: { value: 0 }, uMirrorK: { value: 0 }, uSharp: { value: 0 }, uTime: WORLD_FX.uTime, uNight: WORLD_FX.uNight,
    }, { toneMapped: true });
  }

  /** How big to draw the 3D scene, in real pixels. The last pass always fills the whole canvas. */
  setSize(w: number, h: number): void {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.scene3d.setSize(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    for (const t of [this.z, this.aoRaw, this.ao, this.refl]) t.setSize(hw, hh);
    this.ray.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    let mw = w / 4, mh = h / 4;
    for (const t of this.mips) { t.setSize(Math.max(2, Math.round(mw)), Math.max(2, Math.round(mh))); mw /= 2; mh /= 2; }
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  /** Indoors, corners are close to the camera: shade them tighter and lighter, or they look like soot. */
  room = false;

  render(): void {
    const r = this.renderer, c = this.camera, auto = r.autoClear;
    r.setRenderTarget(this.scene3d);
    r.render(this.scene, c);
    r.autoClear = false;
    // Every pass below covers its whole target, so nothing needs wiping first
    this.nearFar.set(c.near, c.far);
    this.tan.set(c.projectionMatrixInverse.elements[0], c.projectionMatrixInverse.elements[5]);
    const f = this.mFinal.uniforms;
    if (this.contact || this.mirror) this.pass(this.mDepth, this.z);
    if (this.contact) {
      this.mContact.uniforms.uR.value = this.room ? 0.75 : 1.9;
      this.mContact.uniforms.uPix.value = this.z.height / (2 * this.tan.y);
      this.pass(this.mContact, this.aoRaw);
      this.pass(this.mSoften, this.ao);
    }
    if (this.mirror) this.pass(this.mMirror, this.refl);
    if (this.rays > 0.01) { this.mRays.uniforms.uAspect.value = c.aspect; this.pass(this.mRays, this.ray); }
    if (this.glow > 0.001) {
      this.mBright.uniforms.tMirror.value = this.mirror ? this.refl.texture : this.none;
      this.mBright.uniforms.uPx.value.set(1 / this.w, 1 / this.h);
      this.pass(this.mBright, this.mips[0]);
      for (let i = 1; i < LEVELS; i++) this.step(this.mDown, this.mips[i - 1], this.mips[i]);
      for (let i = LEVELS - 1; i > 0; i--) this.step(this.mUp, this.mips[i], this.mips[i - 1]);
    }
    f.uAoK.value = this.contact ? (this.room ? 0.5 : 0.92) : 0;
    f.uMirrorK.value = this.mirror ? 1 : 0;
    f.uFaint.value = this.faint; f.uThrob.value = this.throb;
    f.uRays.value = this.rays;
    f.uGlow.value = this.glow * 0.6;
    f.uScenePx.value.set(1 / this.w, 1 / this.h);
    f.uSharp.value = Math.min(0.2, Math.max(0, r.domElement.width / this.w - 1) * 0.5);
    this.pass(this.mFinal, null);
    r.autoClear = auto;
  }

  private step(m: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget): void {
    m.uniforms.tIn.value = from.texture;
    m.uniforms.uPx.value.set(1 / from.width, 1 / from.height);
    this.pass(m, to);
  }

  dispose(): void {
    for (const t of [this.scene3d, this.z, this.aoRaw, this.ao, this.refl, this.ray, ...this.mips]) t.dispose();
    for (const m of [this.mDepth, this.mContact, this.mSoften, this.mMirror, this.mBright, this.mDown, this.mUp, this.mRays, this.mFinal]) m.dispose();
    this.none.dispose();
    this.quad.dispose();
  }
}
