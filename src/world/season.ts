import * as THREE from 'three';
import { gripAt, lookAt, type Look } from '../systems/seasons';
import { climate } from '../systems/outlands';

/** Shared by every lit surface in the city: turned leaves, lying snow, yellow grass, blossom. */
const U = { x: 0, y: 0, z: 0, w: 0 };
const GLSL = `
#if defined( STANDARD ) && !defined( NO_SEASON )
#ifndef SNOWY
if ( uSeason.x + uSeason.y + uSeason.z + uSeason.w > .001 && ( roughness > .45 || ( roughness > .12 && metalness < .35 && vViewPosition.z > 0. && ( vec4( - vViewPosition, 0. ) * viewMatrix ).y + cameraPosition.y < .6 ) ) )
#else
if ( uSeason.y > .001 )
#endif
{
  vec3 sW = ( vec4( - vViewPosition, 0. ) * viewMatrix ).xyz + cameraPosition;
  vec3 sN = inverseTransformDirection( normal, viewMatrix );
  float sHi = max( diffuseColor.r, diffuseColor.b ), sUp = abs( sN.y );
  // Plants: greener than they are anything else, not too pale, and not a wall or a flat roof
  float sG = smoothstep( .1, .42, ( diffuseColor.g - sHi ) / max( diffuseColor.g, .002 ) ) * ( 1. - smoothstep( .32, .5, diffuseColor.g ) ) * smoothstep( .02, .1, sUp );
  if ( sW.y > 3. ) sG *= 1. - smoothstep( .97, .995, sUp );
  float sTall = smoothstep( .75, 1.3, sW.y );
  vec2 sC = floor( sW.xz / 7. );
  float sR = fract( sin( dot( sC, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  float sFar = smoothstep( 120., 420., length( vViewPosition ) ), sNear = 1. - smoothstep( 14., 45., length( vViewPosition ) );
  float sP = clamp( ( yearN( sW.xz * .33 ) * .65 + yearN( sW.xz * 1.3 + 7. ) * .35 ) * 2.6 - 1.3, -1., 1. );
  // Single leaves and flowers on the grass, each its own size and place, melting into an even colour further off
  vec2 sQ = sW.xz * 7. + yearN( sW.xz * 3. ) * .8, sI = floor( sQ );
  float sF = yearH( sI ), sD = length( fract( sQ ) - .5 - ( vec2( yearH( sI + 3. ), yearH( sI + 9. ) ) - .5 ) * .5 );
  sF = mix( .5, sF * step( sD, .2 + .16 * yearH( sI + 5. ) ), sNear );
  float sL = diffuseColor.g;
  #ifdef EVERGREEN
    sG *= .22;
  #endif
  vec3 sTurn = sR < .4 ? vec3( 2.3, .82, .1 ) : sR < .75 ? vec3( 2.2, 1.25, .16 ) : vec3( 1.9, .34, .1 );
  sTurn = mix( sTurn, vec3( 1.9, .95, .18 ), sFar );
  vec3 sFloor = mix( vec3( 1.05, .95, .3 ), sF > .85 ? vec3( 2.6, .85, .12 ) : vec3( 2.4, 1.35, .2 ), mix( .22, step( .62, sF ), sNear ) * .85 );
  diffuseColor.rgb = mix( diffuseColor.rgb, sL * mix( sFloor, sTurn, sTall ), sG * uSeason.x * mix( .75, .92, sTall ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, sL * vec3( 1.25, 1.12, .38 ), sG * uSeason.z * ( 1. - sTall * .75 ) * ( .55 + .35 * sP ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .86, .42, .56 ), sG * uSeason.w * sTall * step( .72, sR ) * ( .55 + .3 * sP ) * ( 1. - sFar ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( .8, .72, .3 ), vec3( .85, .5, .66 ), step( .5, yearH( sI + 1. ) ) ), sG * uSeason.w * ( 1. - sTall ) * step( .9, sF ) * sNear );
  if ( uSeason.y > .001 ) {
    diffuseColor.rgb = mix( diffuseColor.rgb, sL * vec3( .95, .9, .62 ), sG * min( 1., uSeason.y * 1.5 ) * .6 );
    float sA = smoothstep( .45, .82, sN.y );
    #ifdef SNOW_ROAD
      // Swept down the middle by tyres, grey at the edges
      sA *= smoothstep( .45, .95, .5 + .5 * sP ) * .55;
    #else
      sA *= smoothstep( 1. - uSeason.y * 1.5, 1.25 - uSeason.y * .9, .62 + .38 * sP );
    #endif
    #ifdef EVERGREEN
      sA *= .7;
    #endif
    sA *= min( 1., uSeason.y * 1.6 );
    if ( sW.z < -1990. ) sA *= .4;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .8, .85, .92 ), sA );
    roughnessFactor = mix( roughnessFactor, .88, sA );
    metalnessFactor *= 1. - sA;
  }
}
#endif
`;
const HEAD = `
uniform vec4 uSeason;
float yearH( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float yearN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( yearH( i ), yearH( i + vec2( 1., 0. ) ), f.x ), mix( yearH( i + vec2( 0., 1. ) ), yearH( i + 1. ), f.x ), f.y ); }
`;
let done = false;
/** Has to run before anything is drawn: every standard surface made after this knows what time of year it is. */
export function teachSeasons(): void {
  if (done) return;
  done = true;
  // The same object is handed to every material, so changing it here changes the whole city at once
  (THREE.ShaderLib.physical.uniforms as Record<string, THREE.IUniform>).uSeason = { value: U };
  THREE.ShaderChunk.common = `${THREE.ShaderChunk.common}\n${HEAD}`;
  THREE.ShaderChunk.normal_fragment_maps = `${THREE.ShaderChunk.normal_fragment_maps}\n${GLSL}`;
}
/** NO_SEASON for people and paint, EVERGREEN for palms, SNOW_ROAD for tarmac, SNOWY for cars left out in it. */
export function mark<M extends THREE.Material>(m: M, as: 'NO_SEASON' | 'EVERGREEN' | 'SNOW_ROAD' | 'SNOWY'): M {
  m.defines = { ...(m.defines ?? {}), [as]: '' };
  return m;
}

const sprite = (draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** Snow, leaves and petals in the air, and how much snow is on the ground. */
export class SeasonFx {
  look: Look = lookAt(0, 12);
  /** Snow on the ground, 0 to 1. */
  lying = 0;
  private started = false;
  private flakes: THREE.Points;
  private bits: THREE.Points;
  private vel: Float32Array;
  private shade = '';
  constructor(scene: THREE.Scene) {
    const cloud = (n: number, r: number, h: number, size: number, map: THREE.Texture): THREE.Points => {
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = (Math.random() - 0.5) * r; a[i * 3 + 1] = Math.random() * h; a[i * 3 + 2] = (Math.random() - 0.5) * r; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ map, size, transparent: true, depthWrite: false, opacity: 0, alphaTest: 0.02 }));
      p.frustumCulled = false; p.visible = false; p.userData.solid = false;
      scene.add(p);
      return p;
    };
    this.flakes = cloud(3200, 60, 26, 0.13, sprite((x) => { const g = x.createRadialGradient(16, 16, 1, 16, 16, 15); g.addColorStop(0, '#fff'); g.addColorStop(0.5, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); }));
    this.bits = cloud(170, 46, 14, 0.17, sprite((x) => { x.translate(16, 16); x.rotate(0.9); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, -14); x.quadraticCurveTo(11, -2, 0, 14); x.quadraticCurveTo(-9, -1, 0, -14); x.fill(); }));
    this.vel = Float32Array.from({ length: 170 }, () => Math.random());
  }

  grip(wet: number): number { return gripAt(this.look, this.lying, wet); }
  /** Whatever is coming down is coming down as snow. */
  get snowing(): boolean { return this.look.cold > 0.45; }

  update(dt: number, t: number, day: number, hour: number, fall: number, cam: THREE.Vector3, outdoors: boolean): void {
    const l = (this.look = lookAt(day, hour)), snow = this.snowing ? fall : 0;
    const rest = l.cold * 0.42;
    if (!this.started) { this.started = true; this.lying = rest; }
    this.lying += snow > 0.1 ? Math.min(l.cold - this.lying, dt * 0.02 * snow) : (rest - this.lying) * Math.min(1, dt * (rest > this.lying ? 0.05 : 0.006 + (1 - l.cold) * 0.12));
    this.lying = Math.max(0, Math.min(1, this.lying));
    U.x = outdoors ? l.leaf : 0; U.y = outdoors ? this.lying : 0; U.z = outdoors ? l.dry : 0; U.w = outdoors ? l.bloom : 0;

    const f = this.flakes, fm = f.material as THREE.PointsMaterial;
    f.visible = outdoors && snow > 0.02;
    if (f.visible) {
      fm.opacity = Math.min(1, snow * 1.5);
      const a = f.geometry.getAttribute('position') as THREE.BufferAttribute, p = a.array as Float32Array, down = dt * (1.6 + snow * 1.8), side = dt * (0.5 + snow * 1.6);
      for (let i = 0; i < p.length; i += 3) {
        p[i] += side * (0.6 + Math.sin(t * 0.8 + i) * 0.9); p[i + 1] -= down * (0.7 + (i % 7) * 0.09); p[i + 2] += Math.cos(t * 0.6 + i * 1.3) * side * 0.5;
        if (p[i + 1] < 0) p[i + 1] += 26;
        if (p[i] > 30) p[i] -= 60;
      }
      a.needsUpdate = true;
      f.position.set(cam.x, Math.max(0, cam.y - 10), cam.z);
    }
    const land = climate(cam.x, cam.z), trees = cam.z > 215 ? 0 : Math.max(0, 1 - 2.5 * Math.max(land.desert, land.snow)); // nothing to shed any out at sea, in the desert or up in the snow
    const lots = Math.max(l.leaf, l.bloom * 0.7) * trees, b = this.bits, bm = b.material as THREE.PointsMaterial;
    b.visible = outdoors && lots > 0.15 && cam.y < 40;
    if (b.visible) {
      const want = l.leaf > l.bloom ? '#c8641c' : '#f0b6c8';
      if (want !== this.shade) { this.shade = want; bm.color.set(want); }
      bm.opacity = lots;
      const a = b.geometry.getAttribute('position') as THREE.BufferAttribute, p = a.array as Float32Array;
      for (let i = 0, k = 0; i < p.length; i += 3, k++) {
        const v = this.vel[k], gust = 0.6 + 0.4 * Math.sin(t * 0.35 + v * 6);
        // They fall in the world, not with you: anything left behind comes round again in front
        p[i] += dt * (gust * 1.4 + Math.sin(t * 1.7 + v * 40) * 0.8); p[i + 1] -= dt * (0.55 + v * 0.5 + Math.sin(t * 2.3 + v * 60) * 0.35); p[i + 2] += dt * Math.cos(t * 1.3 + v * 50) * 0.9;
        const x = p[i] - cam.x, z = p[i + 2] - cam.z;
        if (Math.abs(x) > 23 || !Number.isFinite(p[i])) p[i] = cam.x + (((x + 23) % 46) + 46) % 46 - 23;
        if (Math.abs(z) > 23) p[i + 2] = cam.z + (((z + 23) % 46) + 46) % 46 - 23;
        const floor = Math.max(0, cam.y - 5);
        if (p[i + 1] < floor || p[i + 1] > floor + 16) p[i + 1] = floor + 6 + v * 8;
      }
      a.needsUpdate = true;
    }
  }
}
