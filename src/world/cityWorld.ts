import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { QualityPreset } from '../systems/types';
import {
  createSignTexture,
  createSkyscraperFacadeTextures,
  createStonePavingTexture,
  createWetAsphaltTextures,
} from './textures';

interface CarAgent {
  group: THREE.Group;
  fixedZ: number;
  y: number;
  minX: number;
  maxX: number;
  dir: number;
  posX: number;
  speed: number;
}

interface WalkerAgent {
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  waypoints: THREE.Vector3[];
  currentIdx: number;
  pos: THREE.Vector3;
  speed: number;
  phase: number;
  isCrosswalk: boolean;
}

interface DroneAgent {
  group: THREE.Group;
  center: THREE.Vector3;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
}

export interface CameraShot {
  id: string;
  label: string;
  pos: THREE.Vector3;
  lookAt: THREE.Vector3;
  clockOverride?: number;
}

export const REFERENCE_SHOTS: CameraShot[] = [
  { id: 'HERO', label: 'HERO (Sunset Plaza)', pos: new THREE.Vector3(-42, 4.8, 22), lookAt: new THREE.Vector3(-12, 5.5, -18), clockOverride: 17.65 },
  { id: 'PLAZA', label: 'PLAZA (Bench & Fountain)', pos: new THREE.Vector3(-28, 3.2, 16), lookAt: new THREE.Vector3(-12, 3.8, -4), clockOverride: 17.65 },
  { id: 'OVERLOOK', label: 'OVERLOOK (360° City)', pos: new THREE.Vector3(-76, 42, 68), lookAt: new THREE.Vector3(0, 8, -28), clockOverride: 17.65 },
  { id: 'NIGHT', label: 'NIGHT (Neon Skyline)', pos: new THREE.Vector3(-42, 4.8, 22), lookAt: new THREE.Vector3(-12, 5.5, -18), clockOverride: 21.3 },
];

export class CityWorld {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private skyMat: THREE.ShaderMaterial;
  private sunMesh: THREE.Mesh;

  private colliders: THREE.Box3[] = [];
  private nightLights: THREE.Light[] = [];
  private windowMaterials: THREE.MeshStandardMaterial[] = [];

  private cars: CarAgent[] = [];
  private walkers: WalkerAgent[] = [];
  private drones: DroneAgent[] = [];
  private fountainParticles!: THREE.Points;
  private fountainVelocities: Float32Array = new Float32Array(0);

  // Player character controller
  private playerGroup: THREE.Group;
  private playerPos = new THREE.Vector3(-34, 0, 17);
  private playerYaw = Math.PI;
  private playerVelY = 0;
  private keys = new Set<string>();
  private camYaw = -0.35;
  private camPitch = 0.24;
  private camDist = 14;
  private isDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  private quality: QualityPreset = 'High';
  private activeShotIdx = -1; // -1 = free third-person gameplay camera
  private simTime = 0;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#c97a68', 0.0024);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.3, 900);

    // Post-processing with UnrealBloom for crisp arcade-cinematic neon & headlights
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.52,
      0.45,
      0.78
    );
    this.composer.addPass(this.bloomPass);

    // Dynamic Gradient Sky Dome
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#2c2459') },
        uMidColor: { value: new THREE.Color('#c85a82') },
        uHorizonColor: { value: new THREE.Color('#ff9a52') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.28, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), this.skyMat);
    this.scene.add(skyDome);

    // Glowing Sun Disc
    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(14, 24, 24),
      new THREE.MeshBasicMaterial({ color: '#ffcf86' })
    );
    this.scene.add(this.sunMesh);

    // Directional Sun + Hemisphere Fill
    this.sunLight = new THREE.DirectionalLight('#ffb06e', 2.8);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    const d = 135;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight('#82a8e8', '#2a344c', 0.85);
    this.scene.add(this.hemiLight);

    // Build World Geometry
    this.buildGroundRoadsAndPlaza();
    this.buildHeroLandmarksAndSkyline();
    this.buildFountain();
    this.buildStreetFurnitureAndTrees();
    this.buildAmbientTrafficAndCrowd();

    // Build Third-Person Player Avatar
    this.playerGroup = this.createPlayerAvatar();
    this.playerGroup.position.copy(this.playerPos);
    this.scene.add(this.playerGroup);

    this.bindInputs();
    this.updateLightingForClockTime(17.65);
  }

  private addSolidBox(mesh: THREE.Object3D, pad = 0): void {
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    if (pad !== 0) box.expandByScalar(pad);
    this.colliders.push(box);
  }

  private buildGroundRoadsAndPlaza(): void {
    // Rich dark grass terrain base
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshStandardMaterial({ color: '#243c2a', roughness: 0.92, metalness: 0.02 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.08;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Rolling perimeter hills backdrop
    const hillMat = new THREE.MeshStandardMaterial({ color: '#273a32', roughness: 0.95 });
    const hills = [
      { x: -240, z: -260, r: 95, h: 48 },
      { x: -80, z: -290, r: 120, h: 62 },
      { x: 140, z: -280, r: 110, h: 54 },
      { x: 290, z: -200, r: 90, h: 44 },
      { x: -290, z: 180, r: 100, h: 42 },
    ];
    for (const hl of hills) {
      const hm = new THREE.Mesh(new THREE.ConeGeometry(hl.r, hl.h, 12), hillMat);
      hm.position.set(hl.x, hl.h * 0.42, hl.z);
      this.scene.add(hm);
    }

    // Wet Reflective Dark Asphalt Main Avenue (Starter Boulevard: X = -220..220, Z = -13..13)
    const { map: roadMap, roughnessMap: roadRough } = createWetAsphaltTextures();
    roadMap.repeat.set(16, 1);
    roadRough.repeat.set(16, 1);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadMap,
      roughnessMap: roadRough,
      roughness: 0.35,
      metalness: 0.22,
    });
    const mainRoad = new THREE.Mesh(new THREE.PlaneGeometry(440, 26), roadMat);
    mainRoad.rotation.x = -Math.PI / 2;
    mainRoad.position.set(0, 0.01, 0);
    mainRoad.receiveShadow = true;
    this.scene.add(mainRoad);

    // Cross Avenue (North-South at X = -44)
    const crossRoadMap = roadMap.clone();
    crossRoadMap.needsUpdate = true;
    crossRoadMap.repeat.set(12, 1);
    const crossRoad = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 22),
      new THREE.MeshStandardMaterial({ map: crossRoadMap, roughness: 0.36, metalness: 0.2 })
    );
    crossRoad.rotation.x = -Math.PI / 2;
    crossRoad.rotation.z = Math.PI / 2;
    crossRoad.position.set(-44, 0.005, -20);
    crossRoad.receiveShadow = true;
    this.scene.add(crossRoad);

    // Crisp White Zebra Crossings (HERO foreground at X = -32 and X = -56)
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.45 });
    for (const cx of [-30, 34]) {
      for (let z = -9.5; z <= 9.5; z += 2.6) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.04, 1.35), stripeMat);
        stripe.position.set(cx, 0.03, z);
        stripe.receiveShadow = true;
        this.scene.add(stripe);
      }
    }

    // Large-Format Wet Stone Sidewalks & Raised Central Plaza
    const stoneTex = createStonePavingTexture();
    stoneTex.repeat.set(18, 8);
    const plazaMat = new THREE.MeshStandardMaterial({
      map: stoneTex,
      roughness: 0.32,
      metalness: 0.12,
    });

    // South Sidewalk + Plaza Promenade
    const southWalk = new THREE.Mesh(new THREE.BoxGeometry(420, 0.36, 18), plazaMat);
    southWalk.position.set(0, 0.14, 22);
    southWalk.receiveShadow = true;
    this.scene.add(southWalk);

    // North Central Plaza (around Fountain & Business Centre)
    const northPlaza = new THREE.Mesh(new THREE.BoxGeometry(110, 0.36, 62), plazaMat);
    northPlaza.position.set(8, 0.14, -44);
    northPlaza.receiveShadow = true;
    this.scene.add(northPlaza);

    // Raised Upper Promenade Terrace (elevation +2.8 units with smooth accessible ramp!)
    const upperTerrace = new THREE.Mesh(new THREE.BoxGeometry(92, 2.8, 28), plazaMat);
    upperTerrace.position.set(8, 1.4, -84);
    upperTerrace.receiveShadow = true;
    upperTerrace.castShadow = true;
    this.scene.add(upperTerrace);
    this.addSolidBox(upperTerrace);

    // Smooth Pedestrian Ramp up to Upper Terrace
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 18), plazaMat);
    ramp.position.set(-28, 1.35, -62);
    ramp.rotation.x = Math.atan2(2.6, 18);
    ramp.receiveShadow = true;
    this.scene.add(ramp);

    // Hero Elevated Flyover on Left Skyline (Y = 14, Z = -96)
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#68707d', roughness: 0.78 });
    const flyDeck = new THREE.Mesh(new THREE.BoxGeometry(260, 1.4, 16), concreteMat);
    flyDeck.position.set(-55, 14, -96);
    flyDeck.castShadow = true;
    flyDeck.receiveShadow = true;
    this.scene.add(flyDeck);

    // Flyover warm underside LED strip + guardrails
    const flyGlow = new THREE.Mesh(
      new THREE.BoxGeometry(256, 0.25, 0.4),
      new THREE.MeshBasicMaterial({ color: '#ffcf76' })
    );
    flyGlow.position.set(-55, 13.2, -88.2);
    this.scene.add(flyGlow);

    for (const px of [-150, -105, -60, -15, 30]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, 14, 4.4), concreteMat);
      pier.position.set(px, 7, -96);
      pier.castShadow = true;
      pier.receiveShadow = true;
      this.scene.add(pier);
      this.addSolidBox(pier);
    }
  }

  private buildHeroLandmarksAndSkyline(): void {
    // 1. BUSINESS CENTRE Colonnade Building (behind Central Fountain)
    const marbleMat = new THREE.MeshStandardMaterial({ color: '#dcd9d0', roughness: 0.42, metalness: 0.08 });
    const darkGlassMat = new THREE.MeshStandardMaterial({
      color: '#1b3556',
      roughness: 0.14,
      metalness: 0.55,
      emissive: '#3b6ea5',
      emissiveIntensity: 0.28,
    });
    this.windowMaterials.push(darkGlassMat);

    const bcCore = new THREE.Mesh(new THREE.BoxGeometry(44, 24, 22), darkGlassMat);
    bcCore.position.set(6, 12, -58);
    bcCore.castShadow = true;
    bcCore.receiveShadow = true;
    this.scene.add(bcCore);
    this.addSolidBox(bcCore);

    const bcRoof = new THREE.Mesh(new THREE.BoxGeometry(48, 2.2, 26), marbleMat);
    bcRoof.position.set(6, 24.8, -56);
    bcRoof.castShadow = true;
    this.scene.add(bcRoof);

    // 7 Grand Marble Colonnade Pillars
    for (let i = -3; i <= 3; i++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 22, 12), marbleMat);
      col.position.set(6 + i * 6.5, 11, -44.5);
      col.castShadow = true;
      col.receiveShadow = true;
      this.scene.add(col);
      this.addSolidBox(col);
    }
    const bcSign = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 4.4),
      new THREE.MeshBasicMaterial({ map: createSignTexture('BUSINESS CENTRE', 'AVERON COMMERCIAL HUB', '#10182b', '#f8fafc', '#38bdf8') })
    );
    bcSign.position.set(6, 21.6, -42.8);
    this.scene.add(bcSign);

    // 2. SHOPPING DISTRICT Neon Arcade (right side of plaza)
    const shopBody = new THREE.Mesh(
      new THREE.BoxGeometry(24, 18, 34),
      new THREE.MeshStandardMaterial({ color: '#201a38', roughness: 0.4, metalness: 0.3 })
    );
    shopBody.position.set(52, 9, -36);
    shopBody.castShadow = true;
    this.scene.add(shopBody);
    this.addSolidBox(shopBody);

    const shopColors = ['#a855f7', '#38bdf8', '#f472b6'];
    shopColors.forEach((col, i) => {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.55, 34.4),
        new THREE.MeshBasicMaterial({ color: col })
      );
      strip.position.set(39.8, 12.5 + i * 2.2, -36);
      this.scene.add(strip);
    });
    const shopSign = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 5.2),
      new THREE.MeshBasicMaterial({ map: createSignTexture('SHOPPING', 'DISTRICT ARCADE', '#1a1033', '#f5d0fe', '#c084fc') })
    );
    shopSign.rotation.y = -Math.PI / 2;
    shopSign.position.set(39.7, 9.2, -36);
    this.scene.add(shopSign);

    // 3. AVERON Signature Billboard Tower (Left Skyline Hero Landmark!)
    const avFacade = createSkyscraperFacadeTextures(77, '#1d3252', 7, 20);
    const avTowerMat = new THREE.MeshStandardMaterial({
      map: avFacade.map,
      emissiveMap: avFacade.emissiveMap,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.75,
      roughness: 0.22,
      metalness: 0.45,
    });
    this.windowMaterials.push(avTowerMat);
    const avTower = new THREE.Mesh(new THREE.BoxGeometry(28, 118, 26), avTowerMat);
    avTower.position.set(-72, 59, -118);
    avTower.castShadow = true;
    this.scene.add(avTower);
    this.addSolidBox(avTower);

    // Glowing electric-blue vertical corner LEDs on AVERON Tower
    const cyanLedMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    for (const sx of [-14.2, 14.2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 118, 0.45), cyanLedMat);
      rail.position.set(-72 + sx, 59, -104.8);
      this.scene.add(rail);
    }
    const avBillboard = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 9.5),
      new THREE.MeshBasicMaterial({ map: createSignTexture('AVERON', 'GLOBAL ENTERPRISE TOWER', '#0b162c', '#ffffff', '#38bdf8') })
    );
    avBillboard.position.set(-72, 92, -104.6);
    this.scene.add(avBillboard);

    // 4. 360-Degree Metropolitan Skyscraper Ring (28 stepped realistic skyscrapers with real window grids!)
    const skylineSpecs = [
      // North Skyline Wall
      { x: -165, z: -155, w: 28, d: 26, h: 108, tone: '#1e3556', accent: '#38bdf8' },
      { x: -120, z: -162, w: 30, d: 26, h: 132, tone: '#2d3b4e', accent: '#f5b942' },
      { x: -24, z: -158, w: 32, d: 28, h: 146, tone: '#1c3254', accent: '#38bdf8' },
      { x: 26, z: -164, w: 30, d: 26, h: 128, tone: '#22454c', accent: '#38bdf8' },
      { x: 76, z: -156, w: 28, d: 26, h: 112, tone: '#263448', accent: '#f472b6' },
      { x: 126, z: -150, w: 30, d: 26, h: 98, tone: '#1f3658', accent: '#38bdf8' },
      // East Avenue High-Rises
      { x: 115, z: -85, w: 28, d: 28, h: 86, tone: '#2c384a', accent: '#f5b942' },
      { x: 120, z: -32, w: 26, d: 26, h: 74, tone: '#1e3758', accent: '#38bdf8' },
      { x: 118, z: 48, w: 28, d: 26, h: 84, tone: '#24454a', accent: '#38bdf8' },
      { x: 125, z: 108, w: 30, d: 28, h: 102, tone: '#263246', accent: '#c084fc' },
      { x: 178, z: -20, w: 34, d: 32, h: 124, tone: '#1b3152', accent: '#38bdf8' },
      { x: 178, z: 44, w: 32, d: 30, h: 112, tone: '#2f3b4e', accent: '#f5b942' },
      // West Avenue Commercial & Financial Blocks
      { x: -125, z: -64, w: 28, d: 28, h: 92, tone: '#1f3658', accent: '#38bdf8' },
      { x: -128, z: 48, w: 28, d: 26, h: 82, tone: '#2f3d52', accent: '#f5b942' },
      { x: -124, z: 108, w: 30, d: 28, h: 98, tone: '#1e3454', accent: '#38bdf8' },
      { x: -182, z: -24, w: 34, d: 32, h: 126, tone: '#223f48', accent: '#38bdf8' },
      { x: -182, z: 44, w: 32, d: 30, h: 114, tone: '#283346', accent: '#f472b6' },
      // South Residential & Midtown Skyline Ring
      { x: -82, z: 92, w: 28, d: 24, h: 78, tone: '#2d3b4e', accent: '#38bdf8' },
      { x: -24, z: 98, w: 30, d: 24, h: 92, tone: '#1d3454', accent: '#f5b942' },
      { x: 34, z: 96, w: 28, d: 24, h: 86, tone: '#24424a', accent: '#38bdf8' },
      { x: 86, z: 90, w: 28, d: 24, h: 74, tone: '#273448', accent: '#c084fc' },
    ];

    const spireMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.7, roughness: 0.3 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const podiumMat = new THREE.MeshStandardMaterial({ color: '#333b4a', roughness: 0.7 });

    skylineSpecs.forEach((sp, i) => {
      const { map, emissiveMap } = createSkyscraperFacadeTextures(i + 11, sp.tone, 7, Math.max(10, Math.round(sp.h / 7)));
      const mat = new THREE.MeshStandardMaterial({
        map,
        emissiveMap,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.65,
        roughness: 0.26,
        metalness: 0.42,
      });
      this.windowMaterials.push(mat);

      const mainH = sp.h * 0.84;
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(sp.w, mainH, sp.d), mat);
      shaft.position.set(sp.x, mainH / 2, sp.z);
      shaft.castShadow = i < 10;
      this.scene.add(shaft);
      this.addSolidBox(shaft);

      // Ground podium
      const pod = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 3, 10, sp.d + 3), podiumMat);
      pod.position.set(sp.x, 5, sp.z);
      this.scene.add(pod);
      this.addSolidBox(pod);

      // Stepped upper architectural setback tier
      const upH = sp.h - mainH;
      const up = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.72, upH, sp.d * 0.72), mat);
      up.position.set(sp.x, mainH + upH / 2, sp.z);
      this.scene.add(up);

      // Subtle thin crown trim + spire + red aviation beacon on tall towers
      if (sp.h >= 105) {
        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(sp.w * 0.74, 0.45, sp.d * 0.74),
          new THREE.MeshBasicMaterial({ color: sp.accent })
        );
        trim.position.set(sp.x, sp.h - 0.3, sp.z);
        this.scene.add(trim);

        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, 16, 6), spireMat);
        spire.position.set(sp.x, sp.h + 8, sp.z);
        this.scene.add(spire);

        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8), beaconMat);
        beacon.position.set(sp.x, sp.h + 16.4, sp.z);
        this.scene.add(beacon);
      }
    });
  }

  private buildFountain(): void {
    const fx = -8;
    const fz = -28;
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#cfd5df', roughness: 0.25, metalness: 0.1 });

    const outerBasin = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 1.3, 28), stoneMat);
    outerBasin.position.set(fx, 0.8, fz);
    outerBasin.castShadow = true;
    outerBasin.receiveShadow = true;
    this.scene.add(outerBasin);
    this.addSolidBox(outerBasin);

    const waterDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(7.8, 7.8, 0.25, 28),
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0ea5e9',
        emissiveIntensity: 0.8,
        roughness: 0.08,
        metalness: 0.3,
      })
    );
    waterDisc.position.set(fx, 1.38, fz);
    this.scene.add(waterDisc);

    const innerTier = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.0, 2.2, 20), stoneMat);
    innerTier.position.set(fx, 2.2, fz);
    this.scene.add(innerTier);

    const fLight = new THREE.PointLight('#38bdf8', 18, 28);
    fLight.position.set(fx, 3.8, fz);
    this.scene.add(fLight);
    this.nightLights.push(fLight);

    // Animated water jet particles
    const count = 260;
    const positions = new Float32Array(count * 3);
    this.fountainVelocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.resetFountainParticle(i, positions);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.fountainParticles = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: '#bae6fd',
        size: 0.42,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.fountainParticles);
  }

  private resetFountainParticle(i: number, pos: Float32Array): void {
    const isCore = i < 90;
    const angle = Math.random() * Math.PI * 2;
    const r = isCore ? Math.random() * 0.6 : 2.6 + Math.random() * 0.6;
    pos[i * 3] = -8 + Math.cos(angle) * r;
    pos[i * 3 + 1] = isCore ? 3.2 : 1.7;
    pos[i * 3 + 2] = -28 + Math.sin(angle) * r;
    this.fountainVelocities[i * 3] = Math.cos(angle) * (isCore ? 1.2 : 2.2);
    this.fountainVelocities[i * 3 + 1] = isCore ? 8.5 + Math.random() * 3.5 : 5.2 + Math.random() * 2.2;
    this.fountainVelocities[i * 3 + 2] = Math.sin(angle) * (isCore ? 1.2 : 2.2);
  }

  private buildStreetFurnitureAndTrees(): void {
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#1e2430', roughness: 0.4, metalness: 0.65 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#8f5a34', roughness: 0.72 });
    const warmGlow = new THREE.MeshBasicMaterial({ color: '#ffd080' });
    const planterMat = new THREE.MeshStandardMaterial({ color: '#c4cad4', roughness: 0.55 });
    const hedgeMat = new THREE.MeshStandardMaterial({ color: '#2b5e36', roughness: 0.88 });

    // Street Lamp Posts along both sides of Starter Boulevard
    const lampXs = [-88, -56, -24, 8, 40, 72];
    for (const lx of lampXs) {
      for (const lz of [-14.2, 14.2]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 8.2, 8), darkMetal);
        pole.position.set(lx, 4.1, lz);
        pole.castShadow = true;
        this.scene.add(pole);
        this.addSolidBox(pole);

        const armDir = lz < 0 ? 1 : -1;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 2.4), darkMetal);
        arm.position.set(lx, 8.1, lz + armDir * 1.1);
        this.scene.add(arm);

        const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.18, 0.5), warmGlow);
        lampHead.position.set(lx, 7.95, lz + armDir * 2.1);
        this.scene.add(lampHead);

        // Budgeted real PointLights on alternate lamps
        if ((lx === -56 || lx === -24 || lx === 8 || lx === 40) && lz === 14.2) {
          const pl = new THREE.PointLight('#ffcb7d', 14, 30);
          pl.position.set(lx, 7.4, lz - 2.0);
          this.scene.add(pl);
          this.nightLights.push(pl);
        }
      }
    }

    // Glowing Cylindrical Bollards (solid!)
    for (const bx of [-72, -38, -22, -6, 10, 26, 42, 58]) {
      for (const bz of [-14.6, 14.6]) {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 1.35, 10), darkMetal);
        body.position.set(bx, 0.82, bz);
        this.scene.add(body);
        this.addSolidBox(body);

        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.22, 10), warmGlow);
        ring.position.set(bx, 1.25, bz);
        this.scene.add(ring);
      }
    }

    // Wooden Benches with Warm Under-Glow LED Strips (solid!)
    const benches = [
      { x: -24, z: 16.5, ry: 0 },
      { x: 14, z: 16.5, ry: 0 },
      { x: -8, z: -17.5, ry: Math.PI },
      { x: -20, z: -28, ry: Math.PI / 2 },
      { x: 4, z: -28, ry: -Math.PI / 2 },
    ];
    for (const b of benches) {
      const grp = new THREE.Group();
      grp.position.set(b.x, 0.32, b.z);
      grp.rotation.y = b.ry;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.22, 1.15), woodMat);
      seat.position.y = 0.72;
      grp.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.95, 0.18), woodMat);
      back.position.set(0, 1.25, -0.5);
      grp.add(back);
      const led = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.1, 0.16), warmGlow);
      led.position.set(0, 0.56, 0.45);
      grp.add(led);
      this.scene.add(grp);
      this.addSolidBox(grp);
    }

    // Planter Boxes + Clipped Hedges + Realistic Multi-Branching Trees!
    const treeSpecs = [
      { x: -34, z: 15.8, species: 'oak' as const },
      { x: -16, z: 15.8, species: 'maple' as const },
      { x: 24, z: 15.8, species: 'oak' as const },
      { x: 48, z: 15.8, species: 'evergreen' as const },
      { x: -26, z: -16.5, species: 'blossom' as const },
      { x: 16, z: -16.5, species: 'oak' as const },
      { x: 30, z: -26, species: 'maple' as const },
      { x: -24, z: -42, species: 'evergreen' as const },
    ];
    for (const ts of treeSpecs) {
      const planter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 4.2), planterMat);
      planter.position.set(ts.x, 0.6, ts.z);
      planter.castShadow = true;
      planter.receiveShadow = true;
      this.scene.add(planter);
      this.addSolidBox(planter);

      const hedge = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.65, 3.6), hedgeMat);
      hedge.position.set(ts.x, 1.25, ts.z);
      this.scene.add(hedge);

      this.buildRealisticTree(ts.x, ts.z, ts.species);
    }
  }

  private buildRealisticTree(x: number, z: number, species: 'oak' | 'evergreen' | 'maple' | 'blossom'): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0.9, z);
    const barkMat = new THREE.MeshStandardMaterial({ color: '#543a26', roughness: 0.92 });

    // Tapered trunk (solid!)
    const trunkH = species === 'evergreen' ? 6.5 : 5.2;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.58, trunkH, 8), barkMat);
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;
    grp.add(trunk);

    const addPad = (ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, col: string) => {
      const pad = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1, 1),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.86 })
      );
      pad.position.set(ox, oy, oz);
      pad.scale.set(sx, sy, sz);
      pad.rotation.set(ox * 0.12, oz * 0.2, -ox * 0.08);
      pad.castShadow = true;
      grp.add(pad);
    };

    if (species === 'evergreen') {
      const greens = ['#1f4d2e', '#265c36', '#2e6b3e', '#387d48', '#448f54'];
      for (let t = 0; t < 5; t++) {
        const r = 2.6 - t * 0.42;
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(r, 2.6, 9),
          new THREE.MeshStandardMaterial({ color: greens[t], roughness: 0.85 })
        );
        cone.position.y = 3.6 + t * 1.45;
        cone.rotation.y = t * 0.45;
        cone.castShadow = true;
        grp.add(cone);
      }
    } else {
      // Forked organic branches
      const branches = [
        { ox: 0.9, oy: 4.8, oz: 0.5, rx: 0.35, rz: -0.5 },
        { ox: -0.9, oy: 4.9, oz: -0.4, rx: -0.3, rz: 0.52 },
        { ox: 0.2, oy: 5.0, oz: -0.9, rx: -0.48, rz: -0.1 },
      ];
      for (const b of branches) {
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 2.8, 6), barkMat);
        br.position.set(b.ox, b.oy, b.oz);
        br.rotation.set(b.rx, 0, b.rz);
        grp.add(br);
      }

      const palette =
        species === 'maple'
          ? ['#b85426', '#d67c32', '#e89e40', '#c4622a']
          : species === 'blossom'
          ? ['#d98ca2', '#ebb0c2', '#f7ccd8', '#cf7c96']
          : ['#265930', '#33703d', '#428748', '#529c54'];

      addPad(0, 6.8, 0, 3.2, 1.5, 3.0, palette[0]);
      addPad(1.8, 6.2, 1.0, 2.3, 1.3, 2.1, palette[1]);
      addPad(-1.9, 6.4, -0.9, 2.4, 1.25, 2.2, palette[0]);
      addPad(0.6, 7.6, -1.1, 2.2, 1.15, 2.0, palette[2]);
      addPad(-1.1, 6.1, 1.6, 2.0, 1.15, 1.9, palette[3]);
      addPad(0, 8.2, 0.2, 1.8, 0.95, 1.7, palette[2]);
    }

    this.scene.add(grp);
    this.addSolidBox(trunk);
  }

  private createWedgeCar(colorHex: string, isSports: boolean, isSUV: boolean): THREE.Group {
    const grp = new THREE.Group();
    const paintMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      metalness: 0.72,
      roughness: 0.18,
    });
    const carbonMat = new THREE.MeshStandardMaterial({ color: '#181c24', metalness: 0.5, roughness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#142238', metalness: 0.85, roughness: 0.08 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#16181d', roughness: 0.85 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#d4dce8', metalness: 0.85, roughness: 0.2 });
    const caliperMat = new THREE.MeshStandardMaterial({ color: '#dc2626', metalness: 0.5, roughness: 0.3 });

    const w = isSports ? 2.5 : isSUV ? 2.55 : 2.35;
    const h = isSUV ? 0.85 : isSports ? 0.56 : 0.68;
    const l = isSports ? 5.2 : isSUV ? 5.3 : 5.0;
    const bodyY = isSUV ? 0.82 : 0.65;

    // Sculpted lower chassis + carbon aero kit
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), paintMat);
    chassis.position.y = bodyY;
    chassis.castShadow = true;
    grp.add(chassis);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.12, 0.6), carbonMat);
    splitter.position.set(0, bodyY - h * 0.45, l * 0.48);
    grp.add(splitter);

    // Sloped greenhouse canopy (beveled prism via tapered cylinder/box!)
    const cabH = isSUV ? 0.75 : isSports ? 0.52 : 0.62;
    const cabL = isSUV ? 2.8 : isSports ? 2.2 : 2.5;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w - 0.36, cabH, cabL), glassMat);
    cabin.position.set(0, bodyY + h * 0.48 + cabH * 0.42, -0.15);
    grp.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.42, 0.08, cabL * 0.85), paintMat);
    roof.position.set(0, bodyY + h * 0.48 + cabH * 0.86, -0.18);
    grp.add(roof);

    // Side mirrors
    for (const sx of [-w * 0.54, w * 0.54]) {
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.18), paintMat);
      mir.position.set(sx, bodyY + h * 0.55, 0.65);
      grp.add(mir);
    }

    // GT Spoiler on sports cars
    if (isSports) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.08, 0.42), carbonMat);
      wing.position.set(0, bodyY + h * 0.5 + 0.32, -l * 0.44);
      grp.add(wing);
    }

    // Glowing White LED DRL Headlights (+Z front) & Crimson Taillight Bar (-Z rear)
    const drlMat = new THREE.MeshBasicMaterial({ color: '#f0f8ff' });
    for (const hx of [-w * 0.32, w * 0.32]) {
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.08), drlMat);
      drl.position.set(hx, bodyY + 0.08, l * 0.50 + 0.02);
      grp.add(drl);
    }
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.25, 0.12, 0.08),
      new THREE.MeshBasicMaterial({ color: '#ff2838' })
    );
    tail.position.set(0, bodyY + 0.1, -l * 0.50 - 0.02);
    grp.add(tail);

    // 4 Deep-Dish Alloy Wheels + Red Brake Calipers
    const wr = isSUV ? 0.46 : 0.38;
    for (const [wx, wz] of [
      [-w * 0.49, l * 0.31],
      [w * 0.49, l * 0.31],
      [-w * 0.49, -l * 0.31],
      [w * 0.49, -l * 0.31],
    ]) {
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(wr, wr, 0.34, 14), wheelMat);
      tyre.rotation.z = Math.PI / 2;
      tyre.position.set(wx, wr, wz);
      grp.add(tyre);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(wr * 0.65, wr * 0.65, 0.36, 10), rimMat);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(wx, wr, wz);
      grp.add(rim);

      const cal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.2), caliperMat);
      cal.position.set(wx, wr + 0.05, wz - 0.1);
      grp.add(cal);
    }

    return grp;
  }

  private createPedestrian(idx: number): {
    group: THREE.Group;
    leftArm: THREE.Mesh;
    rightArm: THREE.Mesh;
    leftLeg: THREE.Mesh;
    rightLeg: THREE.Mesh;
  } {
    const grp = new THREE.Group();
    const jackets = ['#1f2937', '#a83438', '#25634e', '#c49a56', '#304c7e', '#e2e8f0', '#5b3676'];
    const pantsCols = ['#1c2432', '#2f3d52', '#18181c', '#7c6e58'];
    const skins = ['#ecc6a8', '#d6a682', '#a67252', '#744c34'];
    const hairs = ['#1c1816', '#442e20', '#a27a44', '#2a221e'];

    const jacketMat = new THREE.MeshStandardMaterial({ color: jackets[idx % jackets.length], roughness: 0.78 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: pantsCols[idx % pantsCols.length], roughness: 0.82 });
    const skinMat = new THREE.MeshStandardMaterial({ color: skins[idx % skins.length], roughness: 0.65 });
    const hairMat = new THREE.MeshStandardMaterial({ color: hairs[idx % hairs.length], roughness: 0.7 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.95, 0.38), jacketMat);
    torso.position.y = 1.48;
    torso.castShadow = true;
    grp.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), skinMat);
    head.position.y = 2.24;
    grp.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    hair.position.set(0, 2.28, -0.02);
    grp.add(hair);

    // Sunglasses on 1 in 3 pedestrians
    if (idx % 3 === 0) {
      const shades = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.1, 0.08),
        new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.9, roughness: 0.1 })
      );
      shades.position.set(0, 2.26, 0.25);
      grp.add(shades);
    }

    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.85, 0.2), jacketMat);
    leftArm.position.set(-0.48, 1.45, 0);
    grp.add(leftArm);

    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.85, 0.2), jacketMat);
    rightArm.position.set(0.48, 1.45, 0);
    grp.add(rightArm);

    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.98, 0.28), pantsMat);
    leftLeg.position.set(-0.18, 0.5, 0);
    grp.add(leftLeg);

    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.98, 0.28), pantsMat);
    rightLeg.position.set(0.18, 0.5, 0);
    grp.add(rightLeg);

    return { group: grp, leftArm, rightArm, leftLeg, rightLeg };
  }

  private createPlayerAvatar(): THREE.Group {
    const p = this.createPedestrian(4);
    // Give player a signature golden AVERON shoulder trim
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.16, 0.42),
      new THREE.MeshStandardMaterial({ color: '#f5b942', metalness: 0.6, roughness: 0.3 })
    );
    trim.position.y = 1.92;
    p.group.add(trim);
    return p.group;
  }

  private buildAmbientTrafficAndCrowd(): void {
    // 1. Hero Sleek Black Sports Car on left wet road (solid!)
    const heroCar = this.createWedgeCar('#141820', true, false);
    heroCar.position.set(-39, 0.02, 5.5);
    heroCar.rotation.y = Math.PI / 2 - 0.12;
    this.scene.add(heroCar);
    this.addSolidBox(heroCar);

    // 2. Parked Luxury Sedans (solid!)
    const parked = [
      { x: -68, z: -10.2, ry: -Math.PI / 2, col: '#e2e8f0', suv: false },
      { x: 64, z: 10.2, ry: Math.PI / 2, col: '#1e3a8a', suv: true },
    ];
    for (const pk of parked) {
      const c = this.createWedgeCar(pk.col, false, pk.suv);
      c.position.set(pk.x, 0.02, pk.z);
      c.rotation.y = pk.ry;
      this.scene.add(c);
      this.addSolidBox(c);
    }

    // 3. Moving Boulevard + Flyover Traffic
    const carSpecs = [
      { col: '#b2202a', sports: true, suv: false, z: 6.2, y: 0.02, dir: 1, posX: -120, speed: 16 },
      { col: '#e2e8f0', sports: false, suv: false, z: 6.2, y: 0.02, dir: 1, posX: 25, speed: 15 },
      { col: '#1c4e8a', sports: false, suv: true, z: -6.2, y: 0.02, dir: -1, posX: 110, speed: 15.5 },
      { col: '#d97706', sports: true, suv: false, z: -6.2, y: 0.02, dir: -1, posX: -45, speed: 16.5 },
      // Flyover traffic
      { col: '#a8b0be', sports: false, suv: false, z: -92.5, y: 14.72, dir: 1, posX: -130, speed: 22 },
      { col: '#161b24', sports: true, suv: false, z: -99.5, y: 14.72, dir: -1, posX: 40, speed: 23 },
    ];
    for (const cs of carSpecs) {
      const grp = this.createWedgeCar(cs.col, cs.sports, cs.suv);
      this.scene.add(grp);
      this.cars.push({
        group: grp,
        fixedZ: cs.z,
        y: cs.y,
        minX: -175,
        maxX: 175,
        dir: cs.dir,
        posX: cs.posX,
        speed: cs.speed,
      });
    }

    // 4. Walking Pedestrians (clear of Z = +/-14.6 bollards!)
    const routes: THREE.Vector3[][] = [
      [new THREE.Vector3(-90, 0.32, 19.5), new THREE.Vector3(90, 0.32, 19.5), new THREE.Vector3(90, 0.32, 23.5), new THREE.Vector3(-90, 0.32, 23.5)],
      [new THREE.Vector3(60, 0.32, -17.5), new THREE.Vector3(-25, 0.32, -17.5), new THREE.Vector3(-25, 0.32, -38), new THREE.Vector3(35, 0.32, -38)],
      [new THREE.Vector3(-30, 0.32, 19.5), new THREE.Vector3(-30, 0.32, -17.5), new THREE.Vector3(-22, 0.32, -17.5), new THREE.Vector3(-22, 0.32, 19.5)],
    ];

    for (let i = 0; i < 14; i++) {
      const rIdx = i % routes.length;
      const route = routes[rIdx];
      const startIdx = i % route.length;
      const nextIdx = (startIdx + 1) % route.length;
      const startPos = route[startIdx].clone().lerp(route[nextIdx], ((i * 37) % 100) / 100);
      if (rIdx === 2 && Math.abs(startPos.z) < 14.5) startPos.copy(route[startIdx]);
      const ped = this.createPedestrian(i);
      ped.group.position.copy(startPos);
      this.scene.add(ped.group);
      this.walkers.push({
        ...ped,
        waypoints: route,
        currentIdx: nextIdx,
        pos: startPos,
        speed: 3.2 + (i % 4) * 0.45,
        phase: i * 1.3,
        isCrosswalk: rIdx === 2,
      });
    }

    // 5. 3 Aerial Skyline Drones patrolling above plaza
    const droneBodyMat = new THREE.MeshStandardMaterial({ color: '#1e2430', metalness: 0.7, roughness: 0.3 });
    const droneLedMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    for (let i = 0; i < 3; i++) {
      const dGrp = new THREE.Group();
      dGrp.add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 1.6), droneBodyMat));
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), droneLedMat);
      led.position.y = -0.28;
      dGrp.add(led);
      this.scene.add(dGrp);
      this.drones.push({
        group: dGrp,
        center: new THREE.Vector3(-20 + i * 28, 28 + i * 7, -56 - i * 16),
        rx: 24 + i * 6,
        rz: 14 + i * 4,
        speed: 0.24 - i * 0.03,
        phase: i * 2.1,
      });
    }
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const el = this.renderer.domElement;
    el.addEventListener('mousedown', (e) => {
      if (e.button === 0 || e.button === 2) {
        this.isDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });
    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.isDragging || this.activeShotIdx >= 0) return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.camYaw -= dx * 0.0055;
      this.camPitch = Math.max(0.06, Math.min(1.15, this.camPitch + dy * 0.0045));
    });
    el.addEventListener(
      'wheel',
      (e) => {
        this.camDist = Math.max(6, Math.min(34, this.camDist + e.deltaY * 0.015));
      },
      { passive: true }
    );
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  public setQuality(q: QualityPreset): void {
    this.quality = q;
    this.renderer.shadowMap.enabled = q !== 'Low';
    this.bloomPass.enabled = q !== 'Low';
    this.bloomPass.strength = q === 'High' ? 0.52 : 0.34;
    this.renderer.setPixelRatio(q === 'High' ? Math.min(window.devicePixelRatio, 2) : q === 'Med' ? 1.25 : 1);
    for (const l of this.nightLights) {
      l.visible = q !== 'Low';
    }
  }

  public cycleReferenceShot(): CameraShot | null {
    this.activeShotIdx += 1;
    if (this.activeShotIdx >= REFERENCE_SHOTS.length) {
      this.activeShotIdx = -1;
      return null;
    }
    return REFERENCE_SHOTS[this.activeShotIdx];
  }

  public clearReferenceShot(): void {
    this.activeShotIdx = -1;
  }

  public updateLightingForClockTime(clockTime: number): void {
    const t = ((clockTime % 24) + 24) % 24;
    // Sun elevation angle (rises at 6:00, peaks at 12:00, sets at 18:15)
    const sunAngle = ((t - 6) / 12) * Math.PI;
    const sunY = Math.sin(sunAngle);
    const sunX = -Math.cos(sunAngle) * 260;
    const sunZ = -180;
    this.sunLight.position.set(sunX, Math.max(12, sunY * 220), sunZ);
    this.sunMesh.position.set(sunX * 1.5, sunY * 260, -340);
    this.sunMesh.visible = sunY > -0.06;

    const isNight = t >= 19.2 || t < 5.6;
    const isGolden = (t >= 16.5 && t < 19.2) || (t >= 5.6 && t < 7.5);

    if (isNight) {
      this.skyMat.uniforms.uTopColor.value.set('#050918');
      this.skyMat.uniforms.uMidColor.value.set('#0e1c38');
      this.skyMat.uniforms.uHorizonColor.value.set('#1c2e54');
      this.sunLight.color.set('#5a82c8');
      this.sunLight.intensity = 0.65;
      this.hemiLight.color.set('#38568c');
      this.hemiLight.groundColor.set('#141c2c');
      this.hemiLight.intensity = 0.55;
      (this.scene.fog as THREE.FogExp2).color.set('#121c34');
      (this.scene.fog as THREE.FogExp2).density = 0.0024;
    } else if (isGolden) {
      this.skyMat.uniforms.uTopColor.value.set('#2a2258');
      this.skyMat.uniforms.uMidColor.value.set('#cc5884');
      this.skyMat.uniforms.uHorizonColor.value.set('#ff9950');
      this.sunLight.color.set('#ffac64');
      this.sunLight.intensity = 2.85;
      this.hemiLight.color.set('#8aa4e6');
      this.hemiLight.groundColor.set('#303852');
      this.hemiLight.intensity = 0.85;
      (this.scene.fog as THREE.FogExp2).color.set('#d27c6a');
      (this.scene.fog as THREE.FogExp2).density = 0.0020;
    } else {
      this.skyMat.uniforms.uTopColor.value.set('#1f6fd4');
      this.skyMat.uniforms.uMidColor.value.set('#6cb4f5');
      this.skyMat.uniforms.uHorizonColor.value.set('#cfe6ff');
      this.sunLight.color.set('#fff6e5');
      this.sunLight.intensity = 3.1;
      this.hemiLight.color.set('#b8d8ff');
      this.hemiLight.groundColor.set('#445264');
      this.hemiLight.intensity = 0.95;
      (this.scene.fog as THREE.FogExp2).color.set('#bcd4ee');
      (this.scene.fog as THREE.FogExp2).density = 0.0014;
    }

    const lightsOn = this.quality !== 'Low' && (t >= 17.2 || t < 6.4);
    for (const l of this.nightLights) l.visible = lightsOn;

    const winEmissive = isNight ? 1.05 : isGolden ? 0.68 : 0.08;
    for (const wm of this.windowMaterials) wm.emissiveIntensity = winEmissive;
  }

  private collidesAt(x: number, y: number, z: number): boolean {
    const playerBox = new THREE.Box3(
      new THREE.Vector3(x - 0.55, y + 0.15, z - 0.55),
      new THREE.Vector3(x + 0.55, y + 2.3, z + 0.55)
    );
    for (const box of this.colliders) {
      if (playerBox.intersectsBox(box)) return true;
    }
    return false;
  }

  public update(dt: number, clockTime: number): void {
    const clampedDt = Math.min(0.05, dt);
    this.simTime += clampedDt;
    this.updateLightingForClockTime(clockTime);

    // 1. Third-person movement with strict solid AABB sliding collisions
    if (this.activeShotIdx < 0) {
      let moveF = 0;
      let moveR = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveR += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveR -= 1;

      const isMoving = moveF !== 0 || moveR !== 0;
      if (isMoving) {
        const len = Math.hypot(moveF, moveR);
        moveF /= len;
        moveR /= len;
        const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 16 : 9.5;
        const fwdX = -Math.sin(this.camYaw);
        const fwdZ = -Math.cos(this.camYaw);
        const rightX = Math.cos(this.camYaw);
        const rightZ = -Math.sin(this.camYaw);

        const dx = (fwdX * moveF + rightX * moveR) * speed * clampedDt;
        const dz = (fwdZ * moveF + rightZ * moveR) * speed * clampedDt;

        // Axis-separated solid sliding collision check (zero walking through solid walls/props!)
        const nextX = Math.max(-190, Math.min(190, this.playerPos.x + dx));
        if (!this.collidesAt(nextX, this.playerPos.y, this.playerPos.z)) {
          this.playerPos.x = nextX;
        }
        const nextZ = Math.max(-145, Math.min(145, this.playerPos.z + dz));
        if (!this.collidesAt(this.playerPos.x, this.playerPos.y, nextZ)) {
          this.playerPos.z = nextZ;
        }
        this.playerYaw = Math.atan2(dx, dz);
      }

      // Jump & gravity
      const groundY = this.playerPos.z > 13 || this.playerPos.z < -13 ? 0.32 : 0.02;
      if (this.keys.has('Space') && this.playerPos.y <= groundY + 0.05) {
        this.playerVelY = 9.2;
      }
      this.playerVelY -= 24 * clampedDt;
      this.playerPos.y = Math.max(groundY, this.playerPos.y + this.playerVelY * clampedDt);
      if (this.playerPos.y <= groundY) this.playerVelY = 0;

      this.playerGroup.position.copy(this.playerPos);
      this.playerGroup.rotation.y = this.playerYaw;
      this.playerGroup.visible = true;

      // Smooth orbit follow camera
      const target = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 2.2, this.playerPos.z);
      const cx = target.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      const cy = target.y + Math.sin(this.camPitch) * this.camDist;
      const cz = target.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      this.camera.position.lerp(new THREE.Vector3(cx, Math.max(1.2, cy), cz), 0.18);
      this.camera.lookAt(target);
    } else {
      const shot = REFERENCE_SHOTS[this.activeShotIdx];
      this.playerGroup.visible = false;
      this.camera.position.lerp(shot.pos, 0.15);
      this.camera.lookAt(shot.lookAt);
    }

    // 2. Traffic light phase (14s green, 6s red at crosswalks)
    const redLight = this.simTime % 20 > 14;
    for (const car of this.cars) {
      let stop = false;
      if (car.y < 1 && redLight) {
        if (car.dir > 0 && car.posX > -42 && car.posX < -32) stop = true;
        else if (car.dir < 0 && car.posX < 46 && car.posX > 36) stop = true;
      }
      if (!stop) {
        car.posX += car.dir * car.speed * clampedDt;
        if (car.dir > 0 && car.posX > car.maxX) car.posX = car.minX;
        else if (car.dir < 0 && car.posX < car.minX) car.posX = car.maxX;
      }
      car.group.position.set(car.posX, car.y, car.fixedZ);
      car.group.rotation.y = car.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }

    // 3. Pedestrians with crosswalk-curb waiting & smooth limb swing
    for (const w of this.walkers) {
      const target = w.waypoints[w.currentIdx];
      const delta = target.clone().sub(w.pos);
      if (delta.length() < 0.8) {
        w.currentIdx = (w.currentIdx + 1) % w.waypoints.length;
      } else {
        const dir = delta.normalize();
        let waiting = false;
        let mult = 1;
        if (w.isCrosswalk) {
          const absZ = Math.abs(w.pos.z);
          const headingIntoRoad = Math.abs(target.z) < 13.5 || w.pos.z * target.z < 0;
          if (absZ >= 14.0 && absZ <= 18.0 && headingIntoRoad && !redLight) waiting = true;
          else if (absZ < 14.0) mult = 1.35;
        }
        if (!waiting) w.pos.addScaledVector(dir, w.speed * mult * clampedDt);
        w.group.position.copy(w.pos);
        w.group.rotation.y = Math.atan2(dir.x, dir.z);

        const swing = waiting ? 0 : Math.sin(this.simTime * 7 + w.phase) * 0.42;
        w.leftArm.rotation.x = swing;
        w.rightArm.rotation.x = -swing;
        w.leftLeg.rotation.x = -swing;
        w.rightLeg.rotation.x = swing;
      }
    }

    // 4. Aerial Skyline Drones
    for (const dr of this.drones) {
      const a = this.simTime * dr.speed + dr.phase;
      dr.group.position.set(
        dr.center.x + Math.cos(a) * dr.rx,
        dr.center.y + Math.sin(a * 2) * 1.4,
        dr.center.z + Math.sin(a) * dr.rz
      );
      dr.group.rotation.y = -a;
    }

    // 5. Fountain Water Particles
    const posAttr = this.fountainParticles.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < arr.length / 3; i++) {
      this.fountainVelocities[i * 3 + 1] -= 13.5 * clampedDt;
      arr[i * 3] += this.fountainVelocities[i * 3] * clampedDt;
      arr[i * 3 + 1] += this.fountainVelocities[i * 3 + 1] * clampedDt;
      arr[i * 3 + 2] += this.fountainVelocities[i * 3 + 2] * clampedDt;
      if (arr[i * 3 + 1] < 1.3) {
        this.resetFountainParticle(i, arr);
      }
    }
    posAttr.needsUpdate = true;

    if (this.quality === 'Low') {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }
}
