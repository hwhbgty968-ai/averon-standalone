import * as THREE from 'three';

/** Shared uniforms so every surface shader reacts to the same time, wetness and night level. */
export const WORLD_FX = {
  uTime: { value: 0 },
  uWet: { value: 0 },
  /** 0 = bone dry midday ground, 1 = glossy: rain, or the damp sheen of evening and night. */
  uDamp: { value: 1 },
  uNight: { value: 0 },
  uHour: { value: 12 },
  uSunDir: { value: new THREE.Vector3(-0.6, 0.24, -0.75) },
  uSunCol: { value: new THREE.Color('#ff9d5c') },
};

export const NOISE = `
float cfH(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float cfN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(cfH(i), cfH(i+vec2(1,0)), f.x), mix(cfH(i+vec2(0,1)), cfH(i+vec2(1,1)), f.x), f.y); }
`;

// ---------- Time-of-day keyframes (smoothly blended, GTA 6 coastal Vice palette) ----------
interface Key { t: number; top: string; mid: string; hor: string; lit: string; shade: string; sun: string; sunI: number; hemi: string; ground: string; hemiI: number; fog: string; dens: number; win: number; env: number; exp: number }
const NIGHT: Omit<Key, 't'> = { top: '#060a24', mid: '#141c4a', hor: '#6e2d6e', lit: '#564d94', shade: '#0c1130', sun: '#9cb8f0', sunI: 1.18, hemi: '#6b7ec4', ground: '#342c44', hemiI: 1.38, fog: '#1c2046', dens: 0.00115, win: 1.55, env: 1.18, exp: 1.38 };
const DAY: Omit<Key, 't'> = { top: '#0c58c4', mid: '#48b0f2', hor: '#d8f4f6', lit: '#ffffff', shade: '#8eb2d8', sun: '#fff1d4', sunI: 4.7, hemi: '#cbe4f8', ground: '#b49c7c', hemiI: 1.12, fog: '#b8dff0', dens: 0.00058, win: 0.0, env: 0.82, exp: 0.94 };
const KEYS: Key[] = [
  { t: 0, ...NIGHT },
  { t: 5, ...NIGHT },
  { t: 6.1, top: '#243a92', mid: '#e87898', hor: '#ffb472', lit: '#ffd2a6', shade: '#864e8c', sun: '#ffa874', sunI: 2.5, hemi: '#a8b0ee', ground: '#52445e', hemiI: 1.3, fog: '#de9692', dens: 0.00105, win: 0.65, env: 1.05, exp: 1.1 },
  { t: 8, ...DAY },
  { t: 15.6, ...DAY },
  { t: 17.0, top: '#1a5ac0', mid: '#78aae6', hor: '#ffd49c', lit: '#ffeac6', shade: '#9e8cb8', sun: '#ffd08e', sunI: 4.5, hemi: '#b2ccf4', ground: '#947862', hemiI: 1.18, fog: '#ecc6a4', dens: 0.00078, win: 0.12, env: 0.95, exp: 1.02 },
  { t: 17.8, top: '#1e3a92', mid: '#ec7692', hor: '#ff964c', lit: '#ffd09c', shade: '#8a4c7a', sun: '#ff9c4e', sunI: 4.65, hemi: '#a4a4e2', ground: '#8c625e', hemiI: 1.32, fog: '#e69082', dens: 0.00095, win: 0.42, env: 1.15, exp: 1.1 },
  { t: 18.8, top: '#16246e', mid: '#cf4886', hor: '#ff7446', lit: '#ff8a88', shade: '#5c2c6e', sun: '#ff8268', sunI: 1.75, hemi: '#847ed2', ground: '#4a324e', hemiI: 1.36, fog: '#a6547e', dens: 0.00108, win: 1.15, env: 1.18, exp: 1.24 },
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
        // Towering cumulus standing on the horizon, lit from the sun's side
        if (dir.y > -.01 && dir.y < .42) {
          vec2 az = normalize(dir.xz + 1e-4);
          vec2 cp = vec2(az.x * 2.6 + az.y * 1.9, az.y * 2.6 - az.x * 1.9) + vec2(0., dir.y * 7.5) + uTime * .0011;
          float shape = fbm(cp * 1.15) + fbm(cp * 3.4 + 5.) * .28;
          float top = .1 + .24 * cfN(az * 2.3 + 3.);
          float cu = smoothstep(.0, .07, shape - .53 - smoothstep(0., top, dir.y) * .3);
          vec2 toSun = vec2(dot(normalize(uSunDir.xz + 1e-4), vec2(-az.y, az.x)) * .16, .12);
          float sh2 = fbm((cp + toSun) * 1.15) + fbm((cp + toSun) * 3.4 + 5.) * .28;
          float l2 = clamp((shape - sh2) * 3.6 + .52 + dir.y * .9, 0., 1.);
          vec3 cuc = mix(mix(uCloudShade, hor, .42), uCloudLit, l2);
          cuc += uSunColor * pow(sd, 14.) * .8 * uGlow;
          col = mix(col, mix(cuc, hor, .3 * (1. - smoothstep(0., .12, dir.y))), cu * smoothstep(-.005, .03, dir.y) * (.9 - uNight * .35));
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
  u.uSunDir.value.copy(s.sunDir); u.uNight.value = s.night; u.uCloudAmount.value = 0.92 - s.night * 0.34;
  u.uGlow.value = THREE.MathUtils.smoothstep(s.sunDir.y, -0.06, 0.04);
  WORLD_FX.uSunDir.value.copy(s.sunDir);
  WORLD_FX.uSunCol.value.copy(s.sun);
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
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.011 }, uVignette: { value: 0.28 }, uAberration: { value: 0.00024 }, uNight: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uVignette, uAberration, uNight; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - .5; float r2 = dot(c, c); vec2 off = c * r2 * uAberration * 18.;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float l = dot(col, vec3(.2126,.7152,.0722));
      // GTA 6 Vice split-tone: deep cyan-violet shadows, warm sunset coral-gold highlights, crisp punchy mids
      vec3 shadTint = mix(vec3(.93, 1.01, 1.07), vec3(.94, .95, 1.1), uNight);
      vec3 hiTint = mix(vec3(1.07, 1.0, .93), vec3(1.06, .98, 1.04), uNight);
      col *= mix(shadTint, hiTint, smoothstep(.02, .58, l));
      col = mix(vec3(dot(col, vec3(.2126,.7152,.0722))), col, 1.2);
      col = max(col, 0.); col = pow(col / .18, vec3(1.05)) * .18;
      col *= 1. - uVignette * smoothstep(.22, .88, r2 * 2.1);
      col += (hash(vUv * 1700. + fract(uTime)) - .5) * uGrain * (.22 + sqrt(max(l, 0.)));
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

/** Turquoise shallows over pale sand, darker reef patches, and foam that rolls in and slides back out. */
const SHORE = `#include <color_fragment>
        { float off = max(0., vWP.z - SHORE_Z); float deep = 1. - exp(-off / 95.);
          float reef = cfN(vWP.xz * .021 + 4.) * .65 + cfN(vWP.xz * .07) * .35;
          vec3 shal = mix(vec3(.16, .62, .6), vec3(.05, .36, .42), smoothstep(.5, .78, reef) * smoothstep(6., 40., off));
          diffuseColor.rgb = mix(shal, diffuseColor.rgb, deep);
          float edge = 2.2 + sin(uTime * .55 + vWP.x * .045) * 1.3 + (cfN(vWP.xz * vec2(.22, .5) + uTime * .12) - .5) * 4.;
          float lace = cfN(vWP.xz * 1.7 + uTime * .25) * .6 + cfN(vWP.xz * 4.3 - uTime * .3) * .4;
          float foam = smoothstep(edge + 1.1, edge - .3, off) * smoothstep(.28, .55, lace);
          float roll = fract(off * .055 + uTime * .06 + cfN(vWP.xz * .03) * .9);
          foam += smoothstep(.93, .985, roll) * smoothstep(.45, .72, lace) * smoothstep(46., 8., off) * .7;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .97, .96), clamp(foam, 0., 1.)); }`;

/** Ocean and pool surface: two ripple layers scrolling across each other in world space, turquoise shallows, and sunset sun-glitter path. */
export function createWaterMaterial(color: string, normal: THREE.Texture, scale = 14, shoreZ?: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.08, metalness: 0.14, envMapIntensity: 1.65 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WORLD_FX.uTime;
    sh.uniforms.uSunDir = WORLD_FX.uSunDir;
    sh.uniforms.uSunCol = WORLD_FX.uSunCol;
    sh.uniforms.uWN = { value: normal };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uTime; uniform vec3 uSunDir, uSunCol; uniform sampler2D uWN;' + (shoreZ === undefined ? '' : NOISE))
      .replace('#include <color_fragment>', shoreZ === undefined ? '#include <color_fragment>' : SHORE.replace(/SHORE_Z/g, shoreZ.toFixed(1)))
      .replace('#include <normal_fragment_maps>', `
        vec3 wWorldN = vec3(0., 1., 0.);
        { vec2 p = vWP.xz / ${scale.toFixed(1)};
          vec3 a = texture2D(uWN, p + uTime * vec2(.016,.011)).xyz * 2. - 1.;
          vec3 b = texture2D(uWN, p * .37 - uTime * vec2(.009,-.006)).xyz * 2. - 1.;
          vec3 cN = texture2D(uWN, p * .061 + uTime * vec2(.002,.003)).xyz * 2. - 1.;
          float fade = 1. / (1. + length(vWP - cameraPosition) * .006);
          vec2 g = (a.xy * .2 + b.xy * .22) * fade + cN.xy * .07;
          wWorldN = normalize(vec3(g.x, 1.6, g.y));
          normal = normalize((viewMatrix * vec4(wWorldN, 0.)).xyz); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 wV = normalize(cameraPosition - vWP);
          vec3 wH = normalize(wV + normalize(uSunDir));
          float glint = pow(max(dot(wWorldN, wH), 0.), 260.) * 2.6 + pow(max(dot(wWorldN, wH), 0.), 36.) * .26;
          float sunUp = smoothstep(-.03, .12, uSunDir.y);
          reflectedLight.directSpecular += uSunCol * glint * sunUp; }`);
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
  const evening = t < 12 ? 1 - THREE.MathUtils.smoothstep(t, 6.4, 8.2) : THREE.MathUtils.smoothstep(t, 16.6, 19.4) * 0.72 + THREE.MathUtils.smoothstep(t, 15.6, 17.2) * 0.28;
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

/**
 * Next-gen Tower Glass + 3D Parallax Interior Mapping:
 * Every glass pane tilts slightly for realistic curtain-wall reflection breakup AND raycasts an actual 3D room
 * (lit ceiling panel, back wall, side walls, dark floor, warm/cyan penthouse tones) behind the glass as you move past!
 */
export function addTowerGlass(m: THREE.MeshStandardMaterial, cols: number, rows: number): void {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.uNight = WORLD_FX.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGP; varying vec2 vGU; varying vec3 vGN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = (modelMatrix * vec4(position,1.)).xyz; vGU = uv; vGN = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNight; varying vec3 vGP; varying vec2 vGU; varying vec3 vGN;
        float gH(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float pane = smoothstep(.35, .6, metalnessFactor); vec2 gid = floor(vGU * vec2(${cols.toFixed(1)}, ${rows.toFixed(1)})) + floor(vGP.xz / 40.) * 7.;
        { vec3 tilt = vec3(gH(gid) - .5, (gH(gid + 5.3) - .5) * 1.4, gH(gid + 9.1) - .5) * .055 * pane;
          normal = normalize(normal + (viewMatrix * vec4(tilt, 0.)).xyz); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 gv = normalize(vGP - cameraPosition); vec3 gn = normalize((vec4(normal, 0.) * viewMatrix).xyz); vec3 gr = reflect(gv, gn);
          float az = atan(gr.x, gr.z) * 9. + (vGP.x + vGP.z) * .012; float b = floor(az); float f = fract(az);
          float ht = .05 + .34 * gH(vec2(b, 3.)) * step(.06, f);
          float city = smoothstep(ht + .02, ht - .02, gr.y) * pane;
          reflectedLight.indirectSpecular *= mix(1., .34 + .14 * gH(vec2(b, 8.)), city);
          reflectedLight.indirectSpecular *= mix(1., .8 + .4 * gH(gid + 2.), pane);
          // 3D Parallax Interior Room Raycast inside window panes
          if (pane > .08 && abs(vGN.y) < .65) {
            vec3 wn = normalize(vGN);
            vec3 wt = normalize(cross(vec3(0., 1., 0.), wn));
            vec3 wb = vec3(0., 1., 0.);
            vec3 rv = vec3(dot(gv, wt), dot(gv, wb), -dot(gv, wn));
            vec2 ruv = fract(vGU * vec2(${cols.toFixed(1)}, ${rows.toFixed(1)}));
            vec3 ro = vec3(ruv.x * 2. - 1., ruv.y * 2. - 1., 0.);
            float dRoom = .75;
            float tx = (rv.x > 0. ? (1. - ro.x) : (-1. - ro.x)) / (rv.x + (rv.x >= 0. ? 1e-4 : -1e-4));
            float ty = (rv.y > 0. ? (1. - ro.y) : (-1. - ro.y)) / (rv.y + (rv.y >= 0. ? 1e-4 : -1e-4));
            float tz = dRoom / max(rv.z, .08);
            float tHit = min(min(tx, ty), tz);
            vec3 hp = ro + rv * tHit;
            float isCeil = step(ty, min(tx, tz)) * step(0., rv.y);
            float isFloor = step(ty, min(tx, tz)) * step(rv.y, 0.);
            float isBack = step(tz, min(tx, ty));
            float rSeed = gH(gid + 17.3);
            float litRoom = step(.42 - uNight * .24, rSeed);
            vec3 roomTint = rSeed > .84 ? vec3(.55, .88, 1.0) : rSeed > .72 ? vec3(1.0, .62, .78) : vec3(1.0, .82, .56);
            float ceilLamp = smoothstep(.58, .22, length(hp.xz - vec2(0., dRoom * .5))) * isCeil;
            float backGrad = mix(.38, .82, hp.y * .5 + .5) * isBack;
            float wallGrad = mix(.32, .65, hp.y * .5 + .5) * (1. - isCeil) * (1. - isFloor) * (1. - isBack);
            float floorCol = .18 * isFloor;
            float shade = (ceilLamp * 1.45 + backGrad + wallGrad + floorCol) * mix(.18, .92, litRoom);
            float fresOut = pow(1. - clamp(-dot(gv, wn), 0., 1.), 3.);
            vec3 roomCol = roomTint * shade * mix(.32, 1.35, uNight);
            reflectedLight.indirectDiffuse += roomCol * pane * (1. - fresOut * .75);
          } }`);
  };
}

/** Beach sand: wind ripples, trodden patches and a dark wet band by the water. */
export function addSand(m: THREE.MeshStandardMaterial, wetZ: number): void {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSP = (modelMatrix * vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSP;\n${NOISE}
        float sandH(vec2 p){ float dune = cfN(p * .09) * 1.6; float rp = sin((p.y + cfN(p * .5) * 1.6) * 7. + cfN(p * .22) * 6.) * .5 + .5;
          float feet = cfN(p * 1.9) * .8 + cfN(p * 4.6) * .35; return dune + mix(rp * .16, feet * .3, smoothstep(.4, .65, cfN(p * .13 + 3.))); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wetS = smoothstep(${(wetZ - 7).toFixed(1)}, ${(wetZ - 1).toFixed(1)}, vSP.z + (cfN(vSP.xz * .2) - .5) * 4.);
        { float g = cfN(vSP.xz * 38.); float hh = sandH(vSP.xz); diffuseColor.rgb *= (.8 + .13 * hh + .13 * g) * mix(vec3(1.), vec3(.6, .55, .5), wetS); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(1., .22, wetS);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float fd = 1. / (1. + length(vSP - cameraPosition) * .03); float h0 = sandH(vSP.xz); vec2 gr = vec2(sandH(vSP.xz + vec2(.06, 0.)) - h0, sandH(vSP.xz + vec2(0., .06)) - h0) / .06 * .2 * fd * (1. - wetS * .8);
          normal = normalize(normal + (viewMatrix * vec4(-gr.x, 0., -gr.y, 0.)).xyz); }`);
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
