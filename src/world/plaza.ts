import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE, WORLD_FX } from './cinematic';
import { seeded } from './foliage';

const G = 13.5;

function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), a = new Float32Array(n.getAttribute('position').count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
}

/** Turned stone basins, water that ripples and spills from bowl to bowl, and jets that break up into drops as they fall. */
export class Fountain {
  readonly basin: THREE.Mesh;
  /** See-through water, which must stay out of depth-only passes. */
  readonly soft: THREE.Object3D[] = [];

  constructor(scene: THREE.Scene, fx: number, fz: number) {
    const lathe = (p: [number, number][], seg = 72): THREE.LatheGeometry => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), seg);
    const stone = new THREE.MeshStandardMaterial({ color: '#cfc8ba', roughness: 0.62, metalness: 0 });
    stone.onBeforeCompile = (sh) => { // veins, a tide mark and dark, wet lips
      sh.uniforms.uNight = WORLD_FX.uNight;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vS;\n${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          { vec2 q = vec2(atan(vS.x, vS.z) * 8., vS.y * 1.3 + length(vS.xz) * .8); float v = cfN(q * 1.6 + cfN(q * 3.1) * 2.4), s = cfN(q * vec2(7., 1.1));
            diffuseColor.rgb *= .84 + .2 * v + .08 * cfN(q * 22.); diffuseColor.rgb *= 1. - .3 * smoothstep(.56, .8, s) * smoothstep(.1, 1.2, vS.y); }`);
    };
    const basin = mergeGeometries([
      lathe([[10.35, 0], [10.35, 0.28], [10.15, 0.34], [9.95, 0.42], [9.8, 0.62], [9.72, 1.05], [9.8, 1.22], [10.12, 1.32], [10.2, 1.42], [10.18, 1.56], [10.05, 1.62], [9.2, 1.62], [9.1, 1.56], [9.05, 1.2]]),
    ])!;
    this.basin = new THREE.Mesh(basin, stone);
    this.basin.position.set(fx, 0.1, fz);
    const tiers = new THREE.Mesh(mergeGeometries([
      lathe([[2.9, 1.2], [2.9, 1.62], [2.5, 1.7], [2.05, 1.9], [1.75, 2.3], [1.7, 2.6], [1.95, 2.85], [2.5, 3.0], [3.7, 3.22], [4.9, 3.56], [5.3, 3.78], [5.42, 3.9], [5.36, 3.98], [5.2, 4.0], [5.0, 3.9], [4.2, 3.62]]),
      lathe([[1.25, 3.6], [1.2, 3.95], [0.9, 4.1], [0.62, 4.5], [0.6, 4.9], [0.8, 5.2], [1.3, 5.42], [1.95, 5.66], [2.24, 5.86], [2.3, 5.98], [2.22, 6.04], [2.05, 5.98], [1.6, 5.8]], 48),
      lathe([[0.34, 5.7], [0.3, 6.05], [0.18, 6.12], [0.12, 6.3], [0, 6.32]], 20),
    ])!, stone);
    tiers.position.set(fx, 0, fz);
    for (const m of [this.basin, tiers]) { m.castShadow = m.receiveShadow = true; scene.add(m); }

    // Pools
    const pool = new THREE.MeshStandardMaterial({ color: '#2c7f8d', roughness: 0.07, metalness: 0.1, envMapIntensity: 1.4 });
    pool.onBeforeCompile = (sh) => {
      sh.uniforms.uT = WORLD_FX.uTime; sh.uniforms.uNight = WORLD_FX.uNight;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vS; uniform float uT, uNight; float foamK;\n${NOISE}
          float wv(vec2 p){ return cfN(p * 2.1 + uT * vec2(.9, .7)) + cfN(p * 3.7 - uT * vec2(1.1, .8)) * .6 + cfN(p * 8. + uT * 2.) * .25; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          { float r = length(vS.xz); float land = max(exp(-pow((r - (vS.y > 3. ? 2.55 : 5.75)) * 1.7, 2.)), vS.y > 3. ? 0. : exp(-pow((r - 3.6) * 1.2, 2.)) * .5);
            foamK = smoothstep(.42, .8, cfN(vS.xz * 3.4 + uT * vec2(.6, -.5)) * .7 + cfN(vS.xz * 9. - uT * 1.6) * .45) * land;
            float ca = pow(1. - abs(cfN(vS.xz * 1.5 + uT * .5) - cfN(vS.xz * 1.5 - uT * .4 + 5.)), 9.);
            diffuseColor.rgb = mix(diffuseColor.rgb * (.8 + ca * .55), vec3(.9, .95, .97), foamK * .85); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .8, foamK);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { float e = .06, h = wv(vS.xz); normal = normalize(normal - (viewMatrix * vec4(wv(vS.xz + vec2(e, 0.)) - h, 0., wv(vS.xz + vec2(0., e)) - h, 0.)).xyz * .75); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float r = length(vS.xz), a = atan(vS.x, vS.z), k = cos(a * 6.) * .5 + .5; totalEmissiveRadiance += vec3(.05, .42, .62) * uNight * (.35 + 1.5 * pow(k, 3.) * smoothstep(5., 8.6, r) + .5 * step(3., vS.y)) * (1. + foamK); }`);
    };
    const water = new THREE.Mesh(mergeGeometries([
      new THREE.CircleGeometry(9.15, 56).rotateX(-Math.PI / 2).translate(0, 1.58, 0), new THREE.CircleGeometry(5.05, 40).rotateX(-Math.PI / 2).translate(0, 3.93, 0), new THREE.CircleGeometry(2.1, 28).rotateX(-Math.PI / 2).translate(0, 5.99, 0),
    ])!, pool);
    water.position.set(fx, 0, fz);
    scene.add(water);

    // Sheets of water falling from each lip
    const fall = (r: number, y0: number, y1: number): THREE.BufferGeometry => {
      const p: [number, number][] = [[r - 0.12, y0 + 0.015]];
      for (let i = 0; i <= 8; i++) { const k = i / 8; p.push([r + 0.03 + Math.sqrt(k) * 0.3, y0 - (y0 - y1) * k]); }
      return lathe(p, 96);
    };
    const curtain = new THREE.Mesh(mergeGeometries([fall(5.38, 4.0, 1.56), fall(2.27, 6.04, 3.92)])!, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: WORLD_FX.uTime, uNight: WORLD_FX.uNight },
      vertexShader: 'varying vec3 vS; varying vec2 vUv; void main(){ vS = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vS; varying vec2 vUv; uniform float uT, uNight; ${NOISE}
        void main(){ float r = length(vS.xz), a = atan(vS.x, vS.z) * r, drop = vUv.y;
          float s = cfN(vec2(a * 5., drop * 1.6 - uT * 2.6)) * .55 + cfN(vec2(a * 15., drop * 2.6 - uT * 4.2)) * .45;
          float gap = cfN(vec2(a * 1.7, 3. - uT * .25));
          float al = smoothstep(.3 + drop * .2, .82, s) * smoothstep(.2, .5, gap + .22) * (.8 - drop * .25) + smoothstep(.85, 1., drop) * .3 * s;
          vec3 c = mix(vec3(.78, .87, .92) * (.75 + .5 * s), vec3(.16, .42, .6) * (.6 + s), uNight);
          gl_FragColor = vec4(c, clamp(al, 0., .8)); }`,
    }));
    curtain.position.set(fx, 0, fz);

    // Jets: every streak's whole flight is worked out on the graphics card from the clock
    const p0: number[] = [], v0: number[] = [], how: number[] = [], rnd = seeded(77);
    const add = (r: number, a: number, y: number, out: number, up: number, land: number, size: number, spread: number): void => {
      const s = (): number => (rnd() - 0.5) * spread, vy = up * (1 + (rnd() - 0.5) * 0.07);
      p0.push(Math.cos(a) * r + s() * 0.05, y, Math.sin(a) * r + s() * 0.05);
      v0.push(Math.cos(a) * out + s(), vy, Math.sin(a) * out + s());
      how.push(rnd(), (vy + Math.sqrt(vy * vy + 2 * G * (y - land))) / G, size * (0.7 + rnd() * 0.6), rnd());
    };
    for (let i = 0; i < 1100; i++) add(0.02, rnd() * 6.28, 6.3, rnd() * 0.35, 12.6, 6.0, 1, 0.5);
    for (let i = 0; i < 1300; i++) add(4.0, ((i % 10) / 10) * Math.PI * 2, 4.0, 1.75, 8.2, 1.6, 0.8, 0.26);
    for (let i = 0; i < 1500; i++) add(8.7, ((i % 16) / 16) * Math.PI * 2 + 0.1, 1.65, -2.7, 7.4, 1.6, 0.75, 0.24);
    for (let i = 0; i < 90; i++) { const a = rnd() * 6.28; add(rnd() > 0.5 ? 5.7 : 2.5 + rnd() * 2, a, 1.6, 0.4, 1.5 + rnd(), 1.4, -1, 0.8); } // mist where it lands
    const q = new THREE.InstancedBufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    q.setIndex([0, 1, 2, 0, 2, 3]);
    q.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(p0), 3));
    q.setAttribute('aV', new THREE.InstancedBufferAttribute(new Float32Array(v0), 3));
    q.setAttribute('aH', new THREE.InstancedBufferAttribute(new Float32Array(how), 4));
    q.instanceCount = how.length / 4;
    const jets = new THREE.Mesh(q, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: WORLD_FX.uTime, uNight: WORLD_FX.uNight },
      vertexShader: `attribute vec3 aP, aV; attribute vec4 aH; uniform float uT; varying vec2 vQ; varying float vA, vMist;
        void main(){ float n = uT / aH.y + aH.x, t = fract(n) * aH.y, k = t / aH.y; vMist = step(aH.z, 0.);
          vec3 v = aV - vec3(0., ${G.toFixed(1)} * t * mix(1., .25, vMist), 0.); vec3 p = aP + aV * t - vec3(0., ${(G / 2).toFixed(2)} * t * t * mix(1., .25, vMist), 0.); p.x += sin(uT * .4) * .012 * t * t * 6.;
          vec4 c = modelViewMatrix * vec4(p, 1.); vec3 d = (modelViewMatrix * vec4(v, 0.)).xyz; float sp = length(d.xy); vec2 al = sp > .05 ? d.xy / sp : vec2(0., 1.); vec2 si = vec2(-al.y, al.x);
          float w = mix((.022 + .05 * k) * abs(aH.z), .7 + k, vMist), l = mix(w * 1.3 + sp * .02, w, vMist);
          w = max(w, -c.z * .0011);
          c.xy += si * position.x * w + al * position.y * l; vQ = position.xy; vA = mix(mix(.75, .38, k) * (1. - smoothstep(.94, 1., k)), .09 * sin(k * 3.14), vMist);
          gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform float uNight; varying vec2 vQ; varying float vA, vMist;
        void main(){ float r = length(vQ); float a = (1. - smoothstep(.25, 1., r)) * vA; if (a < .01) discard;
          vec3 c = mix(vec3(.86, .92, .96) * (1. - .22 * vQ.x), vec3(.3, .62, .85), uNight); gl_FragColor = vec4(c, a); }`,
    }));
    jets.position.set(fx, 0, fz);
    for (const o of [curtain, jets]) { o.frustumCulled = false; o.userData.solid = false; o.renderOrder = 3; scene.add(o); this.soft.push(o); }
  }
}

/** Bistro sets under striped parasols, and festoon lights strung between posts. */
export class CafeTerrace {
  /** Where you cannot walk. */
  readonly solid: THREE.Box3[] = [];
  private bulbs = new THREE.MeshBasicMaterial({ color: '#ffe0a8' });

  constructor(scene: THREE.Scene, sets: { x: number; z: number }[], y: number) {
    const hard: THREE.BufferGeometry[] = [], cloth: THREE.BufferGeometry[] = [], r = seeded(40);
    const cyl = (a: number, b: number, h: number, seg = 10): THREE.CylinderGeometry => new THREE.CylinderGeometry(a, b, h, seg);
    const rod = (a: THREE.Vector3, b: THREE.Vector3, w: number): THREE.BufferGeometry => {
      const d = b.clone().sub(a);
      return cyl(w, w, d.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    };
    const V = (x: number, h: number, z: number): THREE.Vector3 => new THREE.Vector3(x, h, z);
    const cloths = ['#b3202f', '#1f5f94', '#c77a1c', '#1d7a56'];
    sets.forEach((s, i) => {
      const put = (g: THREE.BufferGeometry, hex: string, to = hard): void => { to.push(paint(g.translate(s.x, y, s.z), hex)); };
      put(cyl(0.52, 0.52, 0.035, 32).translate(0, 0.745, 0), '#e6e0d4');
      put(new THREE.TorusGeometry(0.52, 0.02, 6, 32).rotateX(Math.PI / 2).translate(0, 0.742, 0), '#8a6a35');
      put(cyl(0.035, 0.045, 0.72).translate(0, 0.38, 0), '#22252a');
      put(cyl(0.05, 0.3, 0.06, 20).translate(0, 0.03, 0), '#22252a');
      put(cyl(0.028, 0.028, 2.75).translate(0, 1.4, 0), '#d8d4ca');
      for (let k = 0; k < 2; k++) { // a cup on its saucer, and a menu card
        const a = i + k * 2.9;
        put(cyl(0.075, 0.05, 0.012, 16).translate(Math.cos(a) * 0.3, 0.77, Math.sin(a) * 0.3), '#f4f1ea');
        put(cyl(0.042, 0.028, 0.06, 14).translate(Math.cos(a) * 0.3, 0.803, Math.sin(a) * 0.3), '#f4f1ea');
        put(cyl(0.036, 0.036, 0.004, 14).translate(Math.cos(a) * 0.3, 0.831, Math.sin(a) * 0.3), '#3a2012');
      }
      put(new THREE.BoxGeometry(0.1, 0.15, 0.012).rotateX(-0.2).rotateY(i).translate(-0.12, 0.83, 0.16), '#23303a');
      const n = 3 + (i % 2);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + 0.5 + i * 0.7 + (r() - 0.5) * 0.3, out = 0.86 + r() * 0.12, m = new THREE.Matrix4().makeRotationY(-a - Math.PI / 2 + (r() - 0.5) * 0.35).setPosition(Math.cos(a) * out, 0, Math.sin(a) * out);
        const c = (g: THREE.BufferGeometry, hex: string): void => put(g.applyMatrix4(m), hex);
        c(cyl(0.21, 0.2, 0.03, 20).translate(0, 0.455, 0), '#a9814c');
        c(new THREE.TorusGeometry(0.21, 0.014, 5, 22).rotateX(Math.PI / 2).translate(0, 0.45, 0), '#2a221b');
        for (const [lx, lz] of [[0.15, 0.15], [-0.15, 0.15], [0.16, -0.16], [-0.16, -0.16]]) c(rod(V(lx, 0.45, lz), V(lx * 1.25, 0, lz * 1.25), 0.013), '#2a221b');
        c(new THREE.TorusGeometry(0.19, 0.014, 6, 18, Math.PI).scale(1, 1.15, 1).rotateX(0.16).translate(0, 0.66, 0.21), '#2a221b'); // bentwood back, away from the table
        for (const lx of [-0.19, 0.19]) c(rod(V(lx, 0.45, 0.17), V(lx, 0.67, 0.21), 0.014), '#2a221b');
        c(new THREE.TorusGeometry(0.11, 0.01, 5, 14, Math.PI).scale(1, 1.3, 1).rotateX(0.16).translate(0, 0.66, 0.21), '#2a221b');
      }
      // Parasol: eight cloth panels that sag between the ribs, with a scalloped edge
      const R = 1.75, top = 2.82, P = 8, SUB = 6, RINGS = 6, pos: number[] = [], col: number[] = [], A = new THREE.Color(cloths[i % cloths.length]), B = new THREE.Color('#efe8d8');
      const at = (u: number, v: number): THREE.Vector3 => { // u panels round, v 0 = tip, 1 = edge
        const f = u - Math.floor(u), sag = Math.sin(f * Math.PI), a = (u / P) * Math.PI * 2, rr = R * v * (1 - 0.055 * sag);
        return V(Math.cos(a) * rr, top - 0.62 * v ** 1.25 - 0.05 * sag * v, Math.sin(a) * rr);
      };
      const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, k: THREE.Color): void => { for (const p of [a, b, c]) { pos.push(p.x, p.y, p.z); col.push(k.r, k.g, k.b); } };
      for (let u = 0; u < P * SUB; u++) {
        const a = u / SUB, b = (u + 1) / SUB, k = Math.floor(a) % 2 ? B : A;
        for (let v = 0; v < RINGS; v++) { const p = at(a, v / RINGS), q = at(b, v / RINGS), s2 = at(a, (v + 1) / RINGS), t = at(b, (v + 1) / RINGS); tri(p, q, s2, k); tri(q, t, s2, k); }
        const p = at(a, 1), q = at(b, 1), hang = (w: number): number => 0.12 + 0.05 * Math.abs(Math.sin(w * Math.PI * 2)), p2 = p.clone().setY(p.y - hang(a)), q2 = q.clone().setY(q.y - hang(b));
        tri(p, q, p2, k); tri(q, q2, p2, k);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      cloth.push(g.rotateZ((r() - 0.5) * 0.05).translate(s.x, y, s.z));
      for (let k = 0; k < P; k++) put(rod(at(k, 0.04), at(k, 0.98).add(V(0, -0.015, 0)), 0.008), '#c9c3b4');
      put(new THREE.SphereGeometry(0.045, 10, 8).translate(0, top + 0.03, 0), '#8a6a35');
      this.solid.push(new THREE.Box3(V(s.x - 0.95, y - 0.3, s.z - 0.95), V(s.x + 0.95, y + 1.1, s.z + 0.95)));
    });

    // Festoon lights
    const xs = sets.map((s) => s.x), zs = sets.map((s) => s.z), x0 = Math.min(...xs) - 2.5, x1 = Math.max(...xs) + 2.4, z0 = Math.min(...zs) - 2.2, z1 = Math.max(...zs) + 2.5, H = 4.1;
    const posts = [V(x0, 0, z1), V(x1, 0, z1), V(x1, 0, z0), V(x0, 0, z0)], globes: THREE.BufferGeometry[] = [];
    for (const p of posts) {
      hard.push(paint(cyl(0.045, 0.06, H).translate(p.x, y + H / 2, p.z), '#1d2126'), paint(cyl(0.12, 0.14, 0.1, 12).translate(p.x, y + 0.05, p.z), '#1d2126'), paint(new THREE.SphereGeometry(0.07, 10, 8).translate(p.x, y + H, p.z), '#8a6a35'));
      this.solid.push(new THREE.Box3(V(p.x - 0.12, y - 0.3, p.z - 0.12), V(p.x + 0.12, y + H, p.z + 0.12)));
    }
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]]) {
      const p = posts[a], q = posts[b], n = Math.round(p.distanceTo(q) / 0.75), pt = (k: number): THREE.Vector3 => p.clone().lerp(q, k).setY(y + H - 0.08 - Math.sin(k * Math.PI) * 0.62);
      for (let k = 0; k < n; k++) {
        hard.push(paint(rod(pt(k / n), pt((k + 1) / n), 0.009), '#15171a'));
        if (k === 0) continue;
        const c = pt(k / n);
        hard.push(paint(cyl(0.02, 0.02, 0.07, 6).translate(c.x, c.y - 0.04, c.z), '#15171a'));
        globes.push(new THREE.SphereGeometry(0.048, 8, 6).translate(c.x, c.y - 0.115, c.z));
      }
    }
    const solid = new THREE.Mesh(mergeGeometries(hard)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.12 }));
    const shade = new THREE.Mesh(mergeGeometries(cloth)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
    solid.castShadow = shade.castShadow = solid.receiveShadow = shade.receiveShadow = true;
    const lit = new THREE.Mesh(mergeGeometries(globes)!, this.bulbs);
    for (const m of [solid, shade, lit]) { m.userData.solid = false; scene.add(m); }
  }

  update(): void { const n = WORLD_FX.uNight.value; this.bulbs.color.setRGB(1 + n * 5, 0.82 + n * 2.4, 0.55 + n * 0.6); }
}

/**
 * One approach to a set of lights: a tapered pole at x = -8.8 on the far right corner, an arm over the lanes, and heads
 * with hoods and a backplate facing oncoming traffic (-Z). Lenses for the main head go at (-3.4, 5.85 / 5.45 / 5.05, -0.18).
 */
export function signalGeometry(arm = true): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: string): void => { parts.push(paint(g, hex)); };
  const head = (x: number, y: number, z: number, k: number, hood: boolean): void => {
    add(new THREE.BoxGeometry(0.36 * k, 1.22 * k, 0.2 * k).translate(x, y, z), '#15171a');
    add(new THREE.BoxGeometry(0.66 * k, 1.5 * k, 0.02).translate(x, y, z + 0.06 * k), '#0b0c0e');
    for (const [w, h, ox, oy] of [[0.66, 0.035, 0, 0.75], [0.66, 0.035, 0, -0.75], [0.035, 1.5, 0.33, 0], [0.035, 1.5, -0.33, 0]]) add(new THREE.BoxGeometry(w * k, h * k, 0.012).translate(x + ox * k, y + oy * k, z + 0.045 * k), '#c79a17');
    if (hood) for (const q of [0.4, 0, -0.4]) add(new THREE.CylinderGeometry(0.175 * k, 0.175 * k, 0.24 * k, 14, 1, true, Math.PI * 0.62, Math.PI * 1.76).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(x, y + q * k, z - 0.2 * k), '#0d0e10');
  };
  const pole = '#5d6266';
  add(new THREE.CylinderGeometry(0.075, 0.13, 6.2, 12).translate(-8.8, 3.1, 0), pole);
  add(new THREE.CylinderGeometry(0.21, 0.24, 0.34, 12).translate(-8.8, 0.17, 0), pole);
  add(new THREE.SphereGeometry(0.09, 10, 8).translate(-8.8, 6.2, 0), pole);
  add(new THREE.BoxGeometry(0.2, 0.3, 0.16).translate(-8.8, 1.15, -0.16), '#c79a17'); // crossing button
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12).rotateX(Math.PI / 2).translate(-8.8, 1.13, -0.25), '#d5d9dd');
  head(-8.8, 3.1, -0.24, 0.72, true);
  if (arm) {
    add(new THREE.CylinderGeometry(0.075, 0.045, 5.9, 10).rotateZ(Math.PI / 2).rotateY(Math.PI).translate(-5.9, 5.98, 0), pole);
    add(new THREE.CylinderGeometry(0.025, 0.025, 2.1, 8).rotateZ(-1.05).translate(-7.9, 6.2 - 0.62, 0), pole);
    head(-3.4, 5.45, -0.02, 1, true);
  }
  return mergeGeometries(parts)!;
}
