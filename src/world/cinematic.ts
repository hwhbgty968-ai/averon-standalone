import * as THREE from 'three';

/** Shared uniforms so every surface shader reacts to the same time, wetness and night level. */
export const WORLD_FX = {
  uTime: { value: 0 },
  uWet: { value: 0 },
  /** 0 = bone dry midday ground, 1 = glossy: rain, or the damp sheen of evening and night. */
  uDamp: { value: 1 },
  uNight: { value: 0 },
  uHour: { value: 12 },
};

export const NOISE = `
float cfH(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float cfN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(cfH(i), cfH(i+vec2(1,0)), f.x), mix(cfH(i+vec2(0,1)), cfH(i+vec2(1,1)), f.x), f.y); }
`;

// ---------- Time-of-day keyframes (smoothly blended, no popping between modes) ----------
interface Key { t: number; top: string; mid: string; hor: string; lit: string; shade: string; sun: string; sunI: number; hemi: string; ground: string; hemiI: number; fog: string; dens: number; win: number; env: number; exp: number }
const NIGHT: Omit<Key, 't'> = { top: '#050a1e', mid: '#141b3e', hor: '#4a2f5e', lit: '#3d4d86', shade: '#0b1130', sun: '#a3b4dc', sunI: 1.1, hemi: '#6f78a8', ground: '#3a3242', hemiI: 1.25, fog: '#1d1e40', dens: 0.0013, win: 1.5, env: 1.1, exp: 1.35 };
const DAY: Omit<Key, 't'> = { top: '#1658b8', mid: '#6aabe2', hor: '#dbe8ea', lit: '#ffffff', shade: '#a4b8d2', sun: '#fff1d8', sunI: 4.1, hemi: '#d3dfee', ground: '#a3937c', hemiI: 1.05, fog: '#c6d9e4', dens: 0.00062, win: 0.0, env: 0.7, exp: 0.9 };
const KEYS: Key[] = [
  { t: 0, ...NIGHT },
  { t: 5, ...NIGHT },
  { t: 6.1, top: '#26428c', mid: '#e58a92', hor: '#ffbe82', lit: '#ffd0a4', shade: '#8a5c8e', sun: '#ffb482', sunI: 2.4, hemi: '#a9b4e8', ground: '#51485c', hemiI: 1.3, fog: '#e0a290', dens: 0.0011, win: 0.6, env: 1.0, exp: 1.1 },
  { t: 8, ...DAY },
  { t: 15.6, ...DAY },
  { t: 17.0, top: '#1f4fa4', mid: '#7fa6d8', hor: '#ffd09a', lit: '#ffe2ba', shade: '#a68aa8', sun: '#ffd296', sunI: 4.0, hemi: '#b0c4f0', ground: '#6a5a56', hemiI: 1.25, fog: '#ecc3a0', dens: 0.00085, win: 0.18, env: 0.95, exp: 1.05 },
  { t: 17.8, top: '#22418f', mid: '#d9789c', hor: '#ffa766', lit: '#ffb98a', shade: '#84457f', sun: '#ffa45c', sunI: 4.4, hemi: '#b9acd8', ground: '#7c6460', hemiI: 1.55, fog: '#e88f7c', dens: 0.0011, win: 0.65, env: 1.15, exp: 1.15 },
  { t: 18.8, top: '#141f5c', mid: '#8f3f92', hor: '#ff6f62', lit: '#f2709a', shade: '#40296a', sun: '#d687b4', sunI: 1.3, hemi: '#7a70c8', ground: '#33284c', hemiI: 1.45, fog: '#8f4a82', dens: 0.0012, win: 1.2, env: 1.15, exp: 1.3 },
  { t: 19.7, ...NIGHT },
  { t: 24, ...NIGHT },
];
const _c = new THREE.Color();
const mixC = (out: THREE.Color, a: string, b: string, f: number): THREE.Color => out.set(a).lerp(_c.set(b), f);

export interface TodState { top: THREE.Color; mid: THREE.Color; hor: THREE.Color; lit: THREE.Color; shade: THREE.Color; sun: THREE.Color; hemi: THREE.Color; ground: THREE.Color; fog: THREE.Color; sunI: number; hemiI: number; dens: number; win: number; env: number; exp: number; night: number; lightDir: THREE.Vector3; sunDir: THREE.Vector3 }
const col = () => new THREE.Color();
const state: TodState = { top: col(), mid: col(), hor: col(), lit: col(), shade: col(), sun: col(), hemi: col(), ground: col(), fog: col(), sunI: 0, hemiI: 0, dens: 0, win: 0, env: 0, exp: 1, night: 0, lightDir: new THREE.Vector3(), sunDir: new THREE.Vector3() };

export function timeOfDay(clock: number): TodState {
  const t = ((clock % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].t <= t) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  let f = (t - a.t) / (b.t - a.t);
  f = f * f * (3 - 2 * f);
  for (const k of ['top', 'mid', 'hor', 'lit', 'shade', 'sun', 'hemi', 'ground', 'fog'] as const) mixC(state[k], a[k], b[k], f);
  for (const k of ['sunI', 'hemiI', 'dens', 'win', 'env', 'exp'] as const) state[k] = a[k] + (b[k] - a[k]) * f;
  state.night = t >= 19.7 || t < 5 ? 1 : t > 17.6 ? (t - 17.6) / 2.1 : t < 6.6 ? (6.6 - t) / 1.6 : 0;
  const ang = ((t - 6) / 13) * Math.PI; // sun is up 06:00 to 19:00
  state.sunDir.set(-Math.cos(ang), Math.sin(ang) * 0.95, -0.62).normalize();
  if (t > 19.2 || t < 5.6) state.lightDir.set(-0.45, 0.75, -0.4).normalize(); // moon
  else state.lightDir.set(state.sunDir.x, Math.max(0.3, state.sunDir.y), state.sunDir.z).normalize();
  return state;
}

export function createSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uTopColor: { value: col() }, uMidColor: { value: col() }, uHorizonColor: { value: col() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uCloudLit: { value: col() }, uCloudShade: { value: col() },
      uSunColor: { value: col() }, uCloudAmount: { value: 0.85 }, uGlow: { value: 1 }, uNight: { value: 0 }, uTime: { value: 0 },
    },
    // Direction comes from the local position, so the sky is right wherever the player is in the world
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uTopColor, uMidColor, uHorizonColor, uSunDir, uCloudLit, uCloudShade, uSunColor;
      uniform float uCloudAmount, uGlow, uNight, uTime;
      varying vec3 vDir;
      ${NOISE}
      float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<6;i++){ s += a*cfN(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 7.1; a *= .5; } return s; }
      void main(){
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0., 1.);
        float sd = max(dot(dir, uSunDir), 0.);
        // Colour bands lean toward the sun: warm on that side, cooler opposite
        float side = dot(normalize(dir.xz + 1e-4), normalize(uSunDir.xz)) * .5 + .5;
        vec3 hor = mix(mix(uHorizonColor, uMidColor, .45), uHorizonColor, smoothstep(.1, .9, side));
        vec3 sky = mix(hor, uMidColor, smoothstep(0., .24, h));
        sky = mix(sky, uTopColor, smoothstep(.14, .72, h));
        float below = smoothstep(0., -.08, dir.y);
        if (uNight > .01 && dir.y > 0.) {
          vec2 sp = dir.xz / (dir.y + .35) * 90.;
          float st = cfH(floor(sp));
          vec2 q = fract(sp) - .5;
          sky += vec3(.8,.88,1.) * step(.985, st) * smoothstep(.22, .0, length(q)) * (.35 + .65*fract(st*917.)) * uNight * smoothstep(.04, .3, dir.y) * 1.4;
          vec3 md = normalize(vec3(-.45,.75,-.4));
          float m = dot(dir, md);
          sky += vec3(.95,.96,1.) * smoothstep(.99955, .9997, m) * uNight * 1.6 + vec3(.3,.36,.6) * pow(max(m,0.), 260.) * uNight * .5;
        }
        vec3 col = sky;
        // Sun: tight disc, corona and broad haze
        col += uSunColor * (smoothstep(.99935, .9996, sd) * 9. + pow(sd, 900.) * 2.2 + pow(sd, 70.) * .5 + pow(sd, 9.) * .24) * uGlow;
        if (dir.y > .015) {
          vec2 uv = dir.xz / (dir.y + .12) * 1.15 + uTime * vec2(.0022, .0009);
          float d = fbm(uv * vec2(.85, 1.25));
          float cover = smoothstep(.5, .74, d - (1. - uCloudAmount) * .22);
          float e = fbm(uv * vec2(.85,1.25) + normalize(uSunDir.xz) * .13);
          float lit = clamp((d - e) * 4.2 + .48, 0., 1.);
          vec3 cc = mix(uCloudShade, uCloudLit, lit);
          cc += uSunColor * pow(sd, 10.) * (1. - cover * .7) * 1.3 * uGlow;
          // Thin high cirrus
          float ci = smoothstep(.52, .86, fbm(uv * vec2(.35, 2.6) + 31.)) * .4;
          col = mix(col, uCloudLit, ci * smoothstep(.05, .3, dir.y) * uCloudAmount);
          col = mix(col, cc, cover * smoothstep(.015, .16, dir.y) * min(1., uCloudAmount * 1.05));
        }
        col = mix(col, hor * .9, below);
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function applySky(m: THREE.ShaderMaterial, s: TodState): void {
  const u = m.uniforms;
  u.uTopColor.value.copy(s.top); u.uMidColor.value.copy(s.mid); u.uHorizonColor.value.copy(s.hor);
  u.uCloudLit.value.copy(s.lit); u.uCloudShade.value.copy(s.shade); u.uSunColor.value.copy(s.sun);
  u.uSunDir.value.copy(s.sunDir); u.uNight.value = s.night; u.uCloudAmount.value = 0.9 - s.night * 0.35;
  u.uGlow.value = THREE.MathUtils.smoothstep(s.sunDir.y, -0.06, 0.04);
}

/** Bakes reflections from the actual sky, so glass, water and car paint mirror what is overhead. */
export function bakeSkyEnvironment(renderer: THREE.WebGLRenderer, clock: number): THREE.Texture {
  const sc = new THREE.Scene();
  const mat = createSkyMaterial();
  applySky(mat, timeOfDay(clock));
  mat.uniforms.uGlow.value *= 0.55;
  const geo = new THREE.SphereGeometry(50, 32, 20);
  sc.add(new THREE.Mesh(geo, mat));
  const gm = new THREE.MeshBasicMaterial({ color: timeOfDay(clock).ground });
  const gg = new THREE.CircleGeometry(49, 24);
  const g = new THREE.Mesh(gg, gm);
  g.rotation.x = -Math.PI / 2;
  g.position.y = -1.5;
  sc.add(g);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(sc, 0.01, 0.1, 100).texture;
  pm.dispose(); geo.dispose(); gg.dispose(); gm.dispose(); mat.dispose();
  return tex;
}

/** Screen-space sun shafts. Buildings block them because only bright sky near the sun feeds the blur. */
export const GodRayShader = {
  uniforms: { tDiffuse: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uStrength: { value: 0 }, uColor: { value: new THREE.Color('#ffc890') }, uAspect: { value: 1.7 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uStrength, uAspect; uniform vec3 uColor; varying vec2 vUv;
    float n(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056,.00583715)))); }
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      if (uStrength > .001) {
        vec2 d = (uSun - vUv) / 26. * .9;
        vec2 p = vUv + d * n(gl_FragCoord.xy);
        float acc = 0., w = 1.;
        for (int i = 0; i < 26; i++) {
          vec2 sp = clamp(p, .001, .999);
          vec3 s = min(texture2D(tDiffuse, sp).rgb, vec3(6.));
          float near = smoothstep(.42, .0, length((sp - uSun) * vec2(uAspect, 1.)));
          acc += max(0., dot(s, vec3(.3,.5,.2)) - .75) * near * w;
          w *= .955; p += d;
        }
        base.rgb += uColor * min(acc / 26., 1.2) * uStrength;
      }
      gl_FragColor = base;
    }`,
};

/**
 * Limits how much light one pixel can feed into bloom. Without it, low sun mirrored in the paving is so bright that
 * its glow whites out half the screen. Neon, windows and the sun still glow. Returns the shader unchanged if three.js
 * ever rewrites it (a test watches for that).
 */
export function capBloomInput(highPassShader: string, cap = 1.1): string {
  return highPassShader.replace(/gl_FragColor\s*=\s*mix\(\s*outputColor\s*,\s*texel\s*,\s*alpha\s*\);/, (line) => `texel.rgb *= min( 1.0, ${cap.toFixed(2)} / max( v, 0.0001 ) );\n\t\t\t${line}`);
}

export const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.012 }, uVignette: { value: 0.3 }, uAberration: { value: 0.00022 }, uNight: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uVignette, uAberration, uNight; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - .5; float r2 = dot(c, c); vec2 off = c * r2 * uAberration * 18.;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float l = dot(col, vec3(.2126,.7152,.0722));
      // Teal in the shadows, peach in the highlights, richer mids
      col *= mix(vec3(.96, 1.0, 1.04), vec3(1.05, 1., .94), smoothstep(.02, .6, l));
      col = mix(vec3(dot(col, vec3(.2126,.7152,.0722))), col, 1.14);
      col = max(col, 0.); col = pow(col / .18, vec3(1.03)) * .18;   // contrast pivoting on mid grey
      col *= 1. - uVignette * smoothstep(.2, .85, r2 * 2.2);
      col += (hash(vUv * 1700. + fract(uTime)) - .5) * uGrain * (.25 + sqrt(max(l, 0.)));
      gl_FragColor = vec4(max(col, 0.), 1.);
    }`,
};

/** Tileable ripple normal map built from summed waves. */
export function createWaterNormalTexture(size = 256): THREE.DataTexture {
  const waves: [number, number, number, number][] = [];
  let s = 91;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 34; i++) {
    const kx = Math.round((r() - 0.5) * 30);
    const ky = Math.round((r() - 0.3) * 26);
    const k = Math.hypot(kx, ky) || 1;
    waves.push([kx, ky, r() * 6.28, 1 / Math.pow(k, 1.05)]);
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0;
    for (const [kx, ky, p, a] of waves) {
      const c = Math.cos(((kx * x + ky * y) / size) * Math.PI * 2 + p) * a;
      dx += c * kx; dy += c * ky;
    }
    const nx = -dx * 0.11, ny = -dy * 0.11, l = 1 / Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
    data[i] = (nx * l * 0.5 + 0.5) * 255; data[i + 1] = (ny * l * 0.5 + 0.5) * 255; data[i + 2] = (l * 0.5 + 0.5) * 255; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Ocean and pool surface: two ripple layers scrolling across each other in world space, turquoise shallows. */
export function createWaterMaterial(color: string, normal: THREE.Texture, scale = 14): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.09, metalness: 0.12, envMapIntensity: 1.5 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WORLD_FX.uTime;
    sh.uniforms.uWN = { value: normal };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uTime; uniform sampler2D uWN;')
      .replace('#include <normal_fragment_maps>', `
        { vec2 p = vWP.xz / ${scale.toFixed(1)};
          vec3 a = texture2D(uWN, p + uTime * vec2(.016,.011)).xyz * 2. - 1.;
          vec3 b = texture2D(uWN, p * .37 - uTime * vec2(.009,-.006)).xyz * 2. - 1.;
          vec3 cN = texture2D(uWN, p * .061 + uTime * vec2(.002,.003)).xyz * 2. - 1.;
          float fade = 1. / (1. + length(vWP - cameraPosition) * .006);
          vec2 g = (a.xy * .2 + b.xy * .22) * fade + cN.xy * .07;
          normal = normalize((viewMatrix * vec4(normalize(vec3(g.x, 1.6, g.y)), 0.)).xyz); }`);
  };
  return m;
}

/**
 * Adds close-up surface detail to flat vertex-coloured geometry: paving joints on grey ground, blades and patches on
 * grass, sand grain, plaster and rain streaks on walls, grime near the floor.
 */
export function addSurfaceDetail(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = WORLD_FX.uWet;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWNn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position,1.)).xyz; vWNn = mat3(modelMatrix) * normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vWNn; uniform float uWet;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 cn = normalize(vWNn); float cfUp = step(.85, cn.y); float cfD = length(vWP - cameraPosition);
        float cfNear = 1. - smoothstep(35., 130., cfD);
        float cfGreen = step(diffuseColor.r * 1.12, diffuseColor.g) * step(diffuseColor.b * 1.12, diffuseColor.g);
        float cfGround = cfUp * step(vWP.y, 1.1);
        float big = cfN(vWP.xz * .07) * .6 + cfN(vWP.xz * .31) * .4;
        if (cfGround > .5) {
          if (cfGreen > .5) {
            float bl = cfN(vWP.xz * vec2(9.,13.)) * .5 + cfN(vWP.xz * 31.) * .5;
            diffuseColor.rgb *= .72 + big * .5 + (bl - .5) * .7 * cfNear;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35,1.18,.7), smoothstep(.58,.8,big) * .6);
          } else {
            vec2 g = abs(fract(vWP.xz / 1.5) - .5); float j = smoothstep(.478,.49, max(g.x,g.y)) * cfNear;
            float tile = cfH(floor(vWP.xz / 1.5));
            diffuseColor.rgb *= (.84 + big * .24 + (tile - .5) * .1 * cfNear) * (1. - j * .34);
            diffuseColor.rgb *= 1. + (cfN(vWP.xz * 14.) - .5) * .16 * cfNear;
          }
        } else {
          vec2 wp = abs(cn.x) > abs(cn.z) ? vWP.zy : vWP.xy; if (cfUp > .5) wp = vWP.xz;
          float pl = cfN(wp * 5.) * .5 + cfN(wp * 17.) * .5;
          float streak = cfN(vec2(wp.x * 2.3, wp.y * .13));
          diffuseColor.rgb *= .9 + (pl - .5) * .2 * cfNear + (streak - .4) * .2;
          diffuseColor.rgb *= mix(.74, 1., smoothstep(0., 2.4, vWP.y + streak));
          if (cfGreen > .5) diffuseColor.rgb *= .62 + cfN(vWP.xz * 2.1 + vWP.y * 1.7) * .8;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (cfGround > .5) roughnessFactor = mix(roughnessFactor, .18 + .3 * cfN(vWP.xz * .5), uWet * (1. - cfGreen * .7));`);
  };
}

/** How damp the streets are: dry through the day, glossy from golden hour until morning, and always wet in rain. */
export function dampness(clock: number, rain: number): number {
  const t = ((clock % 24) + 24) % 24;
  const evening = t < 12 ? 1 - THREE.MathUtils.smoothstep(t, 6.4, 8.2) : THREE.MathUtils.smoothstep(t, 15.8, 17.4);
  return Math.max(evening, Math.min(1, rain * 1.4));
}

/** Lets a glossy ground material dry out: matte and paler when dry, exactly as authored when damp. */
export function addDamp(m: THREE.MeshStandardMaterial, dryRough: number, lift: number): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDamp = WORLD_FX.uDamp;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDamp;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float dl = dot(diffuseColor.rgb, vec3(.3, .59, .11));
          vec3 dry = mix(vec3(dl) * vec3(1.03, 1., .95), diffuseColor.rgb, smoothstep(.08, .3, dl)) * ${lift.toFixed(2)};
          diffuseColor.rgb = mix(min(dry, vec3(.8)), diffuseColor.rgb, uDamp); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(${dryRough.toFixed(2)}, roughnessFactor, uDamp);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= uDamp;');
  };
}

/** Gives each building its own scatter of lit windows instead of one repeating pattern. */
export function addWindowScatter(m: THREE.MeshStandardMaterial, cols: number, rows: number): void {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec2 vFU; varying vec3 vWNn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position,1.)).xyz; vFU = uv; vWNn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec2 vFU; varying vec3 vWNn;\n${NOISE}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec2 id = floor(vFU * vec2(${cols}., ${rows}.)); vec2 b = floor(vWP.xz / 98.) + (abs(vWNn.x) > .5 ? 3.1 : 7.7) * sign(vWNn.x + vWNn.z);
          float k = cfH(id + b * 13.7); float fl = cfH(vec2(id.y, b.x + b.y * 3.));
          float on = step(.62 - fl * .22, k); float tint = cfH(id * 1.7 + b);
          totalEmissiveRadiance *= on * (.35 + .9 * fract(k * 37.)) * mix(vec3(1.,.72,.42), vec3(.72,.86,1.), step(.72, tint)); }`);
  };
}

/**
 * Two sun shadows instead of one: a wide one for the city, and a small, very sharp one that follows the player and is
 * redrawn every single frame, so nobody drags a blocky, late shadow behind them. The second light adds no light itself.
 */
export function installNearShadow(): void {
  const src = THREE.ShaderChunk.lights_fragment_begin;
  if (src.includes('nearK')) return;
  const from = src.indexOf('#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )');
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const to = src.indexOf(call, from) + call.length;
  if (from < 0 || to < call.length) return;
  const one = (k: string): string => `getShadow( directionalShadowMap[ ${k} ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ ${k} ] )`;
  THREE.ShaderChunk.lights_fragment_begin = src.slice(0, from) + `#if UNROLLED_LOOP_INDEX == 0
		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
		if ( directLight.visible && receiveShadow ) {
			vec2 nearD = abs( vDirectionalShadowCoord[ 1 ].xy - 0.5 );
			float nearK = 1. - smoothstep( .4, .49, max( nearD.x, nearD.y ) );
			float shade = 1.;
			if ( nearK < 1. ) { directionalLightShadow = directionalLightShadows[ 0 ]; shade = ${one('0')}; }
			if ( nearK > 0. ) { directionalLightShadow = directionalLightShadows[ 1 ]; shade = mix( shade, ${one('1')}, nearK ); }
			directLight.color *= shade;
		}
		#elif defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? ${one('i')} : 1.0;
		#endif
		${call}
		#endif` + src.slice(to);
}
