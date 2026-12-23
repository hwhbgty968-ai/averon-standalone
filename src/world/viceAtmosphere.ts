import * as THREE from 'three';
import solarisUrl from '../assets/billboard_solaris.webp';
import exoticsUrl from '../assets/billboard_exotics.webp';
import pulseUrl from '../assets/billboard_pulse.webp';
import pavingAlbedoUrl from '../assets/paving_albedo.webp';
import pavingNormalUrl from '../assets/paving_normal.webp';
import asphaltAlbedoUrl from '../assets/asphalt_ph_albedo.webp';
import asphaltNormalUrl from '../assets/asphalt_ph_normal.webp';
import asphaltRoughUrl from '../assets/asphalt_ph_rough.webp';
import envSunsetUrl from '../assets/env_sunset_ph.webp';

function loadTex(url: string, srgb: boolean, repeat = false): THREE.Texture | null {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  const loader = new THREE.TextureLoader();
  const t = loader.load(url);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  return t;
}

/** Loads the AI-generated travertine stone albedo + baked Sobel normal map for Central Plaza & sidewalks. */
export function loadVicePavingTextures(): { map: THREE.Texture; normalMap: THREE.Texture } | null {
  const map = loadTex(pavingAlbedoUrl, true, true);
  const normalMap = loadTex(pavingNormalUrl, false, true);
  if (!map || !normalMap) return null;
  return { map, normalMap };
}

/** Loads real scanned CC0 Poly Haven asphalt PBR maps (albedo, normal, roughness). */
export function loadPolyHavenAsphalt(rx = 1, ry = 1): { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture } | null {
  const map = loadTex(asphaltAlbedoUrl, true, true);
  const normalMap = loadTex(asphaltNormalUrl, false, true);
  const roughnessMap = loadTex(asphaltRoughUrl, false, true);
  if (!map || !normalMap || !roughnessMap) return null;
  for (const t of [map, normalMap, roughnessMap]) t.repeat.set(rx, ry);
  return { map, normalMap, roughnessMap };
}

/**
 * Loads real photographed CC0 Poly Haven sunset sky (belfast_sunset_puresky) into a PMREM reflection cubemap
 * so car clearcoat paint, ocean waves, and skyscraper glass reflect authentic sunset clouds!
 */
export function loadPolyHavenSunsetEnv(renderer: THREE.WebGLRenderer, onReady: (env: THREE.Texture) => void): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  const loader = new THREE.TextureLoader();
  loader.load(envSunsetUrl, (eq) => {
    try {
      eq.mapping = THREE.EquirectangularReflectionMapping;
      eq.colorSpace = THREE.SRGBColorSpace;
      const pm = new THREE.PMREMGenerator(renderer);
      pm.compileEquirectangularShader();
      const rt = pm.fromEquirectangular(eq);
      eq.dispose();
      pm.dispose();
      onReady(rt.texture);
    } catch {
      // Fallback safely to procedural sky environment if PMREM fails
    }
  });
}

interface SearchlightRig {
  pivot: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  baseYaw: number;
  speed: number;
  phase: number;
}

interface Seabird {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  cx: number;
  cz: number;
  radius: number;
  y: number;
  speed: number;
  phase: number;
}

/**
 * GTA 6 Vice City atmospheric visual pack:
 * - Illuminated AI-painted neon billboards (SOLARIS BAY, AVERON EXOTICS, PULSE 98.4 FM)
 * - Sweeping downtown & coastal rooftop searchlights
 * - Volumetric car headlight cones + ground illumination + crimson taillight bounce
 * - Coastal seabirds & floating golden-hour dust motes
 */
export class ViceAtmosphere {
  private readonly group = new THREE.Group();
  private searchlights: SearchlightRig[] = [];
  private birds: Seabird[] = [];
  private motesMat!: THREE.PointsMaterial;
  private motes!: THREE.Points;
  private billboardMats: THREE.MeshStandardMaterial[] = [];

  // Volumetric headlight & taillight rig attached to player car
  private carLightsGroup: THREE.Group | null = null;
  private headConeMat: THREE.MeshBasicMaterial | null = null;
  private tailGlowMat: THREE.MeshBasicMaterial | null = null;
  private roadSpot: THREE.SpotLight | null = null;

  constructor(scene: THREE.Scene) {
    this.buildBillboards();
    this.buildSearchlights();
    this.buildSeabirds();
    this.buildSunsetMotes();
    scene.add(this.group);
  }

  private buildBillboards(): void {
    const steelMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.78, roughness: 0.32 });
    const specs: { x: number; y: number; z: number; yaw: number; w: number; h: number; url: string; rim: string; legH: number }[] = [
      // Starter Blvd / Central Plaza heroic billboards (visible immediately on spawn & driving)
      { x: -64, y: 15.5, z: -20, yaw: 0.42, w: 18, h: 10.1, url: exoticsUrl, rim: '#38bdf8', legH: 10.5 },
      { x: 64, y: 15.5, z: -22, yaw: -0.42, w: 18, h: 10.1, url: solarisUrl, rim: '#f472b6', legH: 10.5 },
      // Skyway Flyover boulevard billboard
      { x: 0, y: 14.2, z: 69, yaw: Math.PI, w: 19, h: 10.7, url: pulseUrl, rim: '#e879f9', legH: 8.8 },
      // Coastal beach strip billboard
      { x: 165, y: 13.5, z: 122, yaw: -0.35, w: 17, h: 9.6, url: solarisUrl, rim: '#fb923c', legH: 8.6 },
    ];

    for (const s of specs) {
      const tex = loadTex(s.url, true, false);
      const bGrp = new THREE.Group();
      bGrp.position.set(s.x, s.y, s.z);
      bGrp.rotation.y = s.yaw;

      // Support steel columns
      for (const lx of [-s.w * 0.34, s.w * 0.34]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, s.legH, 8), steelMat);
        leg.position.set(lx, -s.h / 2 - s.legH / 2 + 0.4, -0.3);
        bGrp.add(leg);
      }

      // Dark metallic backing cabinet
      const back = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.7, s.h + 0.7, 0.55), steelMat);
      back.position.z = -0.32;
      bGrp.add(back);

      // Glowing neon trim border (reflects into wet asphalt!)
      const rimMat = new THREE.MeshBasicMaterial({ color: s.rim });
      for (const ry of [-s.h / 2 - 0.32, s.h / 2 + 0.32]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.85, 0.16, 0.22), rimMat);
        bar.position.set(0, ry, 0.02);
        bGrp.add(bar);
      }

      // Emissive illuminated billboard face
      const faceMat = new THREE.MeshStandardMaterial({
        map: tex ?? undefined,
        emissiveMap: tex ?? undefined,
        color: '#ffffff',
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.72,
        roughness: 0.28,
        metalness: 0.1,
      });
      this.billboardMats.push(faceMat);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), faceMat);
      face.position.z = 0.02;
      bGrp.add(face);

      this.group.add(bGrp);
    }
  }

  private buildSearchlights(): void {
    const beamGeo = new THREE.CylinderGeometry(0.45, 7.8, 170, 14, 1, true);
    beamGeo.translate(0, 85, 0);

    const spots: { x: number; y: number; z: number; color: string; yaw: number; speed: number; phase: number }[] = [
      { x: -72, y: 82, z: -118, color: '#38bdf8', yaw: 0.4, speed: 0.34, phase: 0 },
      { x: 46, y: 70, z: -96, color: '#f472b6', yaw: -0.6, speed: 0.28, phase: 1.7 },
      { x: 120, y: 66, z: 68, color: '#fb923c', yaw: 1.1, speed: 0.31, phase: 3.1 },
      { x: -115, y: 68, z: 64, color: '#a855f7', yaw: -1.2, speed: 0.25, phase: 4.5 },
    ];

    for (const sp of spots) {
      const mat = new THREE.MeshBasicMaterial({
        color: sp.color,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const pivot = new THREE.Group();
      pivot.position.set(sp.x, sp.y, sp.z);
      const cone = new THREE.Mesh(beamGeo, mat);
      pivot.add(cone);
      this.group.add(pivot);
      this.searchlights.push({ pivot, mat, baseYaw: sp.yaw, speed: sp.speed, phase: sp.phase });
    }
  }

  private buildSeabirds(): void {
    const birdMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 });
    const wingGeo = new THREE.BoxGeometry(0.75, 0.05, 0.24);
    wingGeo.translate(0.375, 0, 0);
    const wingGeoL = new THREE.BoxGeometry(0.75, 0.05, 0.24);
    wingGeoL.translate(-0.375, 0, 0);
    const bodyGeo = new THREE.ConeGeometry(0.11, 0.55, 5);
    bodyGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(bodyGeo, birdMat));
      const wingL = new THREE.Mesh(wingGeoL, birdMat);
      const wingR = new THREE.Mesh(wingGeo, birdMat);
      g.add(wingL, wingR);
      this.group.add(g);
      this.birds.push({
        group: g,
        wingL,
        wingR,
        cx: -140 + (i % 4) * 115,
        cz: 168 + Math.floor(i / 4) * 28,
        radius: 26 + (i % 5) * 9,
        y: 16 + (i % 4) * 5.5,
        speed: 0.22 + (i % 3) * 0.06,
        phase: i * 1.15,
      });
    }
  }

  private buildSunsetMotes(): void {
    const count = 140;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 180;
      pos[i * 3 + 1] = 1.2 + Math.random() * 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 160 - 10;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motesMat = new THREE.PointsMaterial({
      color: '#ffd29a',
      size: 0.24,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.motes = new THREE.Points(geo, this.motesMat);
    this.motes.frustumCulled = false;
    this.group.add(this.motes);
  }

  /**
   * Attaches dual volumetric headlight beams + ground spotlight + crimson taillight bounce to the player's car.
   */
  public attachToCar(carGroup: THREE.Group): void {
    if (this.carLightsGroup && this.carLightsGroup.parent) {
      this.carLightsGroup.parent.remove(this.carLightsGroup);
    }
    const g = new THREE.Group();
    g.name = '__vice_car_lights__';

    this.headConeMat = new THREE.MeshBasicMaterial({
      color: '#eef8ff',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    // Light in the air thins out with distance, towards the edge of the beam and before it meets the road
    this.headConeMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBeam, vBeamN, vBeamV; varying float vBeamY;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvBeam = position; vBeamN = normalMatrix * normal; vBeamV = -mvPosition.xyz; vBeamY = (modelMatrix * vec4(position, 1.)).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBeam, vBeamN, vBeamV; varying float vBeamY;')
        .replace('#include <opaque_fragment>', 'float far = clamp(1. - vBeam.z / 14., 0., 1.), face = abs(dot(normalize(vBeamN), normalize(vBeamV))); diffuseColor.a *= far * far * face * face * 1.6 * smoothstep(.02, .7, vBeamY);\n#include <opaque_fragment>');
    };
    const coneGeo = new THREE.ConeGeometry(2.1, 14, 28, 1, true);
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, 7.0);

    for (const sx of [-0.68, 0.68]) {
      const beam = new THREE.Mesh(coneGeo, this.headConeMat);
      beam.position.set(sx, 0.62, 2.22);
      beam.rotation.x = 0.08;
      g.add(beam);
    }

    // Soft asphalt crimson glow under rear taillights
    this.tailGlowMat = new THREE.MeshBasicMaterial({
      color: '#ff1e38',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.tailGlowMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPool;').replace('#include <project_vertex>', '#include <project_vertex>\nvPool = position.xz / vec2(1.9, 1.7);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPool;')
        .replace('#include <opaque_fragment>', 'float pool = max(0., 1. - dot(vPool, vPool)); diffuseColor.a *= pool * pool * 1.3;\n#include <opaque_fragment>');
    };
    const tailPool = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.4).rotateX(-Math.PI / 2), this.tailGlowMat);
    tailPool.position.set(0, 0.08, -2.9);
    g.add(tailPool);

    // Real forward road spotlight (only illuminates wet asphalt at dusk/night)
    const spot = new THREE.SpotLight('#e6f4ff', 0, 42, Math.PI / 5.5, 0.55, 1.3);
    spot.position.set(0, 0.85, 2.15);
    const tgt = new THREE.Object3D();
    tgt.position.set(0, 0.0, 22);
    g.add(tgt);
    spot.target = tgt;
    g.add(spot);

    this.roadSpot = spot;
    this.carLightsGroup = g;
    carGroup.add(g);
  }

  public update(simTime: number, dt: number, nightLevel: number, driving: boolean, weatherLevel: number, isHighQuality: boolean): void {
    const dusk = Math.min(1, Math.max(nightLevel, weatherLevel * 0.65));

    // Billboards glow vividly at golden hour & night, crisp and readable in daylight
    const bbGlow = 0.45 + dusk * 0.9;
    for (const m of this.billboardMats) m.emissiveIntensity = bbGlow;

    // Sweeping rooftop searchlights appear from dusk through night
    const beamVis = Math.max(0, (dusk - 0.18) / 0.82);
    for (const sl of this.searchlights) {
      sl.pivot.visible = beamVis > 0.02;
      if (!sl.pivot.visible) continue;
      sl.mat.opacity = beamVis * 0.11;
      sl.pivot.rotation.y = sl.baseYaw + Math.sin(simTime * sl.speed + sl.phase) * 0.65;
      sl.pivot.rotation.z = 0.24 + Math.cos(simTime * sl.speed * 0.7 + sl.phase) * 0.16;
    }

    // Car headlights + crimson taillight pool
    if (this.headConeMat && this.tailGlowMat && this.roadSpot) {
      const active = driving ? Math.max(0.18, dusk) : dusk * 0.35;
      this.headConeMat.opacity = active * 0.12;
      this.tailGlowMat.opacity = active * 0.28;
      this.roadSpot.intensity = driving && isHighQuality ? active * 18 : 0;
    }

    // Coastal seabirds circling over beach & ocean
    for (const b of this.birds) {
      const a = simTime * b.speed + b.phase;
      const nx = b.cx + Math.cos(a) * b.radius;
      const nz = b.cz + Math.sin(a) * b.radius;
      b.group.position.set(nx, b.y + Math.sin(a * 2.2) * 1.1, nz);
      b.group.rotation.y = -a;
      const flap = Math.sin(simTime * 6.5 + b.phase * 3) * 0.48;
      b.wingL.rotation.z = -flap;
      b.wingR.rotation.z = flap;
    }

    // Golden-hour dust motes drift gently
    this.motes.position.y = Math.sin(simTime * 0.35) * 0.5;
    this.motes.rotation.y += dt * 0.012;
    this.motesMat.opacity = (1 - nightLevel * 0.55) * 0.36;
  }
}
