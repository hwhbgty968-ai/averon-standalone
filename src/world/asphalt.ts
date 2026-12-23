import * as THREE from 'three';
import { WORLD_FX } from './cinematic';
import { mark } from './season';

let grainMap: THREE.DataTexture | null = null;
let wearMap: THREE.CanvasTexture | null = null;

function seeded(q: number): () => number { return () => ((q = (q * 16807) % 2147483647) / 2147483647); }

/** 3 m of crushed stone: brightness of each chip, and which way it leans. */
function grain(): THREE.DataTexture {
  if (grainMap) return grainMap;
  const S = 512, r = seeded(8123), h = new Float32Array(S * S), raw = new Float32Array(S * S);
  for (let i = 0; i < raw.length; i++) raw[i] = r();
  const w = (x: number, y: number): number => ((y + S) % S) * S + ((x + S) % S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[w(x, y)] = raw[w(x, y)] * 0.4 + (raw[w(x + 1, y)] + raw[w(x - 1, y)] + raw[w(x, y + 1)] + raw[w(x, y - 1)]) * 0.15;
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = w(x, y) * 4, v = h[w(x, y)];
    d[i] = Math.max(0, Math.min(255, 128 + (v - 0.5) * 330));
    d[i + 1] = Math.max(0, Math.min(255, 128 + (h[w(x + 1, y)] - h[w(x - 1, y)]) * 200));
    d[i + 2] = Math.max(0, Math.min(255, 128 + (h[w(x, y + 1)] - h[w(x, y - 1)]) * 200));
    d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return (grainMap = t);
}

/** 36 m of use: red = cracks, green = tar seals and patches, blue = stains and sun-bleaching (middle grey is clean). */
function wear(): THREE.CanvasTexture {
  if (wearMap) return wearMap;
  const S = 2048, r = seeded(60331), c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d')!;
  x.fillStyle = 'rgb(0,0,128)';
  x.fillRect(0, 0, S, S);
  const wrap = (reach: number, px: number, py: number, f: () => void): void => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      if (px + ox < -reach || px + ox > S + reach || py + oy < -reach || py + oy > S + reach) continue;
      x.save(); x.translate(ox, oy); f(); x.restore();
    }
  };
  for (let i = 0; i < 130; i++) { // broad mottling, then drips of oil
    const px = r() * S, py = r() * S, small = i > 70, R = small ? 8 + r() * 26 : 120 + r() * 260, up = !small && r() > 0.5;
    wrap(R, px, py, () => {
      const g = x.createRadialGradient(px, py, 0, px, py, R);
      g.addColorStop(0, up ? 'rgba(0,0,220,.3)' : small ? 'rgba(0,0,10,.5)' : 'rgba(0,0,40,.34)'); g.addColorStop(1, up ? 'rgba(0,0,220,0)' : 'rgba(0,0,30,0)');
      x.fillStyle = g; x.fillRect(px - R, py - R, R * 2, R * 2);
    });
  }
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) { // trenches dug up and filled again
    const px = r() * S, py = r() * S, along = r() > 0.5, a = 50 + r() * 70, b = 160 + r() * 420, w = along ? a : b, h = along ? b : a;
    wrap(620, px, py, () => { x.fillStyle = `rgba(0,${70 + ((i * 37) % 60)},0,1)`; x.fillRect(px, py, w, h); x.strokeStyle = 'rgba(0,150,0,1)'; x.lineWidth = 3; x.strokeRect(px, py, w, h); });
  }
  const crack = (px: number, py: number, dir: number, len: number, wide: number, tar: boolean, depth: number): void => {
    const pts: [number, number][] = [[px, py]];
    let a = dir;
    for (let k = 0; k < len; k++) {
      a += (r() - 0.5) * 0.95; a += (dir - a) * 0.12;
      px += Math.cos(a) * 13; py += Math.sin(a) * 13;
      pts.push([px, py]);
      if (depth > 0 && r() < 0.1) crack(px, py, a + (r() > 0.5 ? 1 : -1) * (0.7 + r() * 0.7), 4 + r() * 14, wide * 0.7, false, depth - 1);
    }
    wrap(len * 14, pts[0][0], pts[0][1], () => {
      x.strokeStyle = tar ? 'rgba(0,215,0,1)' : 'rgba(210,0,0,1)'; x.lineWidth = wide; x.lineJoin = 'round';
      x.beginPath(); pts.forEach(([u, v], i) => (i ? x.lineTo(u, v) : x.moveTo(u, v))); x.stroke();
    });
  };
  for (let i = 0; i < 26; i++) crack(r() * S, r() * S, Math.floor(r() * 4) * 1.571 + (r() - 0.5) * 0.7, 20 + r() * 60, 1.1 + r() * 0.9, false, 2);
  for (let i = 0; i < 10; i++) crack(r() * S, r() * S, Math.floor(r() * 4) * 1.571 + (r() - 0.5) * 0.3, 40 + r() * 60, 4 + r() * 2.5, true, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return (wearMap = t);
}

/**
 * Makes any road material look like a used street, from where it is in the world, so nothing repeats with the lane markings:
 * stone grain, cracks, sealed cracks, dug-up patches, oil, manholes and paint that has worn off the high spots.
 */
export function addAsphalt(m: THREE.MeshStandardMaterial, o: { base?: string; manholes?: boolean } = {}): void {
  mark(m, 'SNOW_ROAD');
  const before = m.onBeforeCompile, base = new THREE.Color(o.base ?? '#4a4b4e'), key = m.customProgramCacheKey();
  const id = `asphalt|${o.manholes ?? true}|${base.getHexString()}|${m.name}|${key}`;
  m.customProgramCacheKey = () => id;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.tGrain = { value: grain() }; sh.uniforms.tWear = { value: wear() }; sh.uniforms.uWetRoad = WORLD_FX.uDamp;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoad;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRoad; uniform sampler2D tGrain, tWear; uniform float uWetRoad; float roadRough, roadPaint; vec2 roadLean;
        float rH(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec2 w = vRoad.xz; vec3 gr = texture2D(tGrain, w * .333).rgb; vec3 we = texture2D(tWear, w / 36.).rgb;
          float big = texture2D(tWear, vec2(w.y, -w.x) / 131. + .37).b, coarse = texture2D(tGrain, w.yx * .061).r;
          float near = 1. - smoothstep(25., 90., distance(vRoad, cameraPosition));
          vec3 tar = vec3(${base.r.toFixed(4)}, ${base.g.toFixed(4)}, ${base.b.toFixed(4)});
          float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11)), bare = dot(tar, vec3(.3, .59, .11));
          roadPaint = smoothstep(bare * 2., bare * 4., lum);
          float worn = smoothstep(.5, .78, gr.r * .55 + coarse * .3 + (1. - we.b) * .5 + we.r * .5 - .1) * .85;
          diffuseColor.rgb = mix(diffuseColor.rgb, tar * 1.15, roadPaint * worn); roadPaint *= 1. - worn;
          float k = (.62 + .76 * gr.r) * (.66 + .4 * we.b + .28 * big) * (.9 + .2 * coarse);
          k *= mix(1., mix(.68, 1.12, step(.38, we.g)), smoothstep(.2, .3, we.g) * (1. - smoothstep(.62, .75, we.g)));
          k *= 1. - .62 * smoothstep(.65, .85, we.g) - .66 * we.r;
          diffuseColor.rgb *= mix(k, mix(1., k, .35), roadPaint);
          diffuseColor.rgb *= mix(vec3(1.03, 1., .95), vec3(.33, .34, .36), uWetRoad * .9);
          roadLean = (gr.gb - .5) * mix(1.5, .5, uWetRoad) * (1. - roadPaint * .6) * (.25 + .75 * near);
          roadRough = mix((gr.r - .5) * .16 - .3 * smoothstep(.65, .85, we.g) - (.5 - we.b) * -.1, -.18, roadPaint * .6);
          ${o.manholes === false ? '' : `
          vec2 cell = floor(w / 31.), mc = (cell + .22 + .56 * vec2(rH(cell), rH(cell + 7.7))) * 31.; vec2 md = w - mc; float mr = length(md);
          if (mr < .56) {
            float iron = 1. - smoothstep(.34, .355, mr), gap = smoothstep(.325, .335, mr) * iron, set = smoothstep(.56, .5, mr);
            vec2 sq = abs(fract(md * 11.) - .5); float tread = step(.3, max(sq.x, sq.y));
            diffuseColor.rgb = mix(diffuseColor.rgb * mix(1., .7, set), vec3(.07, .068, .066) * (.65 + .5 * tread) * (.7 + .6 * gr.r), iron) * (1. - gap * .75);
            roadRough -= iron * .3; roadPaint *= 1. - iron;
          }`}
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + roadRough * mix(1., .35, uWetRoad), .06, 1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - (viewMatrix * vec4(roadLean.x, 0., roadLean.y, 0.)).xyz);');
  };
}
