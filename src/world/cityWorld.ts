import { EYES, OwnHands, seems } from './eyes';
import { FOOT, Zoom, nextView, shoulder, viewFrom, viewName, type Place, type ViewPrefs } from '../systems/view';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Picture } from './picture';
import { Smooth, rungsFor } from './smooth';
import type { QualityPreset } from '../systems/types';
import { VENUES } from '../systems/catalogs';
import { CARS, drive, fitness, gearAt, knockOn, THIRST, type CarState } from '../systems/carPhysics';
import { carHurt, carryOn, landing, scale, stridePace, strideSwing } from '../systems/moves';
import { breathe, heartbeat, playAt, playSfx, ringOut, rumble, setEars, stepOn, thump, setRainSound, setIndoors, startMusic, stopMusic, startSiren, stopSiren, playMurmur, crank, crankSecs, engineOff } from '../systems/audio';
import { buildHuman, personReady, fist, redress, type Human } from './humans';
import { HomesDistrict } from './homes';
import { Beacon } from './beacon';
import { buildMegaCity, COARSE, type Traffic } from './megacity';
import { CrimeWorld, pose, type Fighter } from './crimeWorld';
import { batchStatic } from './batcher';
import { Gunplay, buildGun, letGo, rigOf, lean } from './gunplay';
import { falloff, type ItemId } from '../systems/inventory';
import type { GunId } from '../systems/crime';
import { undercroftDoor } from '../systems/crime';
import { WAYS, wayOf } from '../systems/society';
import { buildDownside, STAIR } from './downside';
import { buildNinth } from './ninth';
import { Hunters } from './hunters';
import { Folk, PLATE } from './folk';
import { BLACK, buildBlackmere, BELOW, GATES, WINGS, buildPrison, buildUndercroft } from './halls';
import { type JailHost, JailWorld, type Agent, type JailNews } from './jail';
import { Blackmere } from './blackmere';
import { outHour } from '../systems/inside';
import { shrugOff, type Slot } from '../systems/prison';
import { Hideaways } from './hideaways';
import { GREYWATER } from '../systems/outlands';
import { CityServices } from './cityServices';
import { FUEL, METRO, XS, ZS, cityHallDoor, hasCamera, isJunction, signal, type Stop } from '../systems/services';
import { LightPool, toSource, type LightSource } from './lightPool';
import { CAR_SCALE, around, buildCar, buildTruck, carGlass, carMaterial, doorSign, type CarDrive, type CarLook, type Livery, type RideKind } from './cars';
import { addAsphalt } from './asphalt';
import { CafeTerrace, Fountain, signalGeometry } from './plaza';
import { CarFx, Springs, type CarRig } from './carFx';
import { Wear, type WearSave } from './wear';
import { Beat } from './beat';
import { Scenes } from './scenes';
import type { Escape, Fight } from './arrest';
import type { Takedown } from '../systems/arrest';
import type { Hurt } from '../systems/found';
import { SeasonFx, teachSeasons } from './season';
import { seasonOf, sunTime } from '../systems/seasons';
import { plateMesh } from './plates';
import { limitAt, plateOf } from '../systems/speed';
import { buildPalm, frondTexture, sideStep, type Streetscape } from './streetscape';
import { LeafCards, leafMaterial, seeded } from './foliage';
import { WORLD_FX, applySky, bakeSkyEnvironment, addDamp, addSand, addTowerGlass, dampness, createSkyMaterial, createWaterMaterial, createWaterNormalTexture, timeOfDay, installLightSkip, installNearShadow } from './cinematic';
import { EARTH, SHORE_Z, STEP, Solids, type Solid } from './solids';
import { Port } from './port';
import { Outlands } from './outlands';
import { Flight } from './planes';
import { FAR, LAND_Z, levelled } from '../systems/outlands';
import { choose, fall, fallSec, fell, getUp, limp, restAt, restPose, strike as throwIt, unwind, upFrom, type Fall, type Lying, type Move } from './fight';
import { Bodies, Doll, type Blow, type Grounds, type Hull } from './ragdoll';
import { Boarding, Leaf } from './boarding';
import { Loose } from './loose';
import { Shady } from './shady';
import { Roadworks } from './roadworks';
import { squeezed, strike, swerve, under as holeUnder, type Hole, type RoadSave } from '../systems/roads';
import type { OwnBoat } from '../systems/port';
import { CITY_CELLS, WORLD_BOUNDS, cellAt, type Cell } from '../systems/cityPlan';
import { CrashScene, type SceneEvent } from './crashScene';
import { HeistWorld } from './heist';
import { SITES, heistDef, type HeistId, type NoteId, type Plan } from '../systems/heist';
import { buildInterior, refreshInteriorBadges, type InteriorDef } from './interiors';
import { ElevationSystem } from './elevation';
import { RacesAndModsWorld } from './racesWorld';
import { ViceAtmosphere, loadPolyHavenAsphalt, loadPolyHavenSunsetEnv, loadVicePavingTextures } from './viceAtmosphere';
import { getCarPerfMultipliers, type GarageState } from '../systems/garageAndRaces';
import {
  createSignTexture,
  createSkyscraperFacadeTextures,
  createShopfrontTextures,
  createStonePavingTexture,
  createWetAsphaltTextures,
} from './textures';

interface CarAgent {
  /** For long vehicles: how far the straight part reaches either side of the middle. */
  half?: number;
  group: THREE.Group;
  fixedZ: number;
  /** Where it is across the road right now, when it has moved over for road works. */
  z?: number;
  y: number;
  minX: number;
  maxX: number;
  dir: number;
  posX: number;
  /** Seconds left standing on the brake, after hitting somebody. */
  held?: number;
  speed: number;
  v?: number;
}

interface WalkerAgent {
  side?: number;
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  waypoints: THREE.Vector3[];
  currentIdx: number;
  pos: THREE.Vector3;
  speed: number;
  phase: number;
  isCrosswalk: boolean;
  away?: number;
  panic?: number;
}

interface DroneAgent {
  group: THREE.Group;
  center: THREE.Vector3;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
}

/** What a witness would call a paint colour. */
function paintName(hex: string): string {
  const c = new THREE.Color(hex), h = { h: 0, s: 0, l: 0 };
  c.getHSL(h, THREE.SRGBColorSpace);
  if (h.s < 0.16) return h.l < 0.16 ? 'black' : h.l < 0.4 ? 'dark grey' : h.l < 0.78 ? 'silver' : 'white';
  const d = h.h * 360;
  return d < 15 || d >= 335 ? (h.l > 0.75 ? 'pink' : 'red') : d < 40 ? (h.l > 0.6 ? 'beige' : 'orange') : d < 70 ? 'yellow' : d < 165 ? 'green' : d < 195 ? 'teal' : d < 260 ? 'blue' : 'purple';
}
/** How each kind drives: top speed, pull, steering, and how far back the camera sits. `half` is where its nose and tail touch things. */
const HANDLING: Record<RideKind, { top: number; pull: number; turn: number; back: number; up: number; half: number; lift: number; word: string }> = {
  sport: { top: 1.1, pull: 1.15, turn: 1.04, back: 7.3, up: 2.35, half: 1.5, lift: 1.2, word: 'sports car' },
  sedan: { top: 1, pull: 1, turn: 1, back: 7.5, up: 2.55, half: 1.5, lift: 1.3, word: 'sedan' },
  suv: { top: 0.94, pull: 0.92, turn: 0.93, back: 7.9, up: 2.85, half: 1.5, lift: 1.5, word: 'SUV' },
  van: { top: 0.8, pull: 0.66, turn: 0.78, back: 10, up: 3.7, half: 2.1, lift: 2, word: 'van' },
  bus: { top: 0.64, pull: 0.44, turn: 0.55, back: 15, up: 5, half: 4.2, lift: 2.6, word: 'bus' },
};
/** Length, width and side-on shape of each, as the bodywork is actually drawn. */
const HULL: Record<RideKind, [number, number, Hull['kind']]> = { sport: [5.43, 2.0, 'sport'], sedan: [5.55, 2.05, 'low'], suv: [5.5, 2.12, 'tall'], van: [6.6, 2.3, 'box'], bus: [11.2, 2.6, 'box'] };
const rideWord = (l: CarLook): string => (l.livery === 'taxi' ? 'taxi' : HANDLING[l.kind].word);
interface Vehicle { id: number; ride: CarLook; look: string; group: THREE.Group; pos: THREE.Vector3; yaw: number; hp: number; own: boolean; name: string; target: boolean; roll?: number; slide?: CarState | null; wait?: number; started?: boolean; plate?: string; wear?: Wear; goes?: number; fuel: number; flat?: boolean }

interface Leafing { big?: boolean; x: number; y: number; z: number; yaw: number; colour: string; glow: string }
/** A door to go through, and the same door seen from the other side. */
interface DoorWay extends Leafing { after?: () => Leafing | null }

export interface WorldPrompt {
  id: 'skip' | 'jail' | 'pothole' | 'road_crew' | 'heist' | 'heist_door' | 'court' | 'car' | 'stocks' | 'businesses' | 'relationships' | 'venue' | 'talk' | 'spot' | 'homes' | 'undercroft' | 'metro' | 'cityhall' | 'boat' | 'port_talk' | 'port_spot' | 'port_fish' | 'story' | 'shady' | 'plane' | 'stray' | 'far_talk' | 'front' | 'bus' | 'saga';
  label: string;
  venueId?: string;
  target?: string;
}

/** How far you can fly before the chart runs out. */
const FAR_SKY = { minX: FAR.minX, maxX: FAR.maxX, minZ: FAR.minZ, maxZ: 1100 };

export interface MinimapState {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  carX: number;
  carZ: number;
  driving: boolean;
  /** At the wheel of a boat, or a passenger on the ferry. */
  afloat: 'helm' | 'ferry' | null;
  boatX?: number;
  boatZ?: number;
  knots: number;
  flying: boolean;
  planeX?: number;
  planeZ?: number;
  carName?: string;
  fuel?: number;
  speedKmh: number;
  objX?: number;
  objZ?: number;
  gpsX?: number;
  gpsZ?: number;
}

export interface CameraShot {
  id: string;
  label: string;
  pos: THREE.Vector3;
  lookAt: THREE.Vector3;
  clockOverride?: number;
}

const FOUNTAIN_X = -8;
const FOUNTAIN_Z = -28;

export const REFERENCE_SHOTS: CameraShot[] = [
  { id: 'HERO', label: 'HERO (Sunset Plaza)', pos: new THREE.Vector3(0, 5.2, 12), lookAt: new THREE.Vector3(-8, 9, -40), clockOverride: 17.65 },
  { id: 'PLAZA', label: 'PLAZA (Bench & Fountain)', pos: new THREE.Vector3(-14, 3.0, 2), lookAt: new THREE.Vector3(-8, 6.5, -30), clockOverride: 17.65 },
  { id: 'OVERLOOK', label: 'OVERLOOK (360° City)', pos: new THREE.Vector3(-18, 50, 66), lookAt: new THREE.Vector3(-6, 8, -30), clockOverride: 17.65 },
  { id: 'AERIAL', label: 'AERIAL (Whole City)', pos: new THREE.Vector3(-170, 360, 420), lookAt: new THREE.Vector3(10, 0, -30), clockOverride: 17.65 },
  { id: 'VENUES', label: 'VENUES (Pub, Restaurants & Shops)', pos: new THREE.Vector3(0, 5.5, -6), lookAt: new THREE.Vector3(0, 4.5, 30), clockOverride: 20.2 },
  { id: 'SIGNALS', label: 'SIGNALS (Traffic Lights)', pos: new THREE.Vector3(-52, 3.6, 9), lookAt: new THREE.Vector3(-33, 4.6, 14), clockOverride: 17.65 },
  { id: 'PARK', label: 'PARK (City Park & Pond)', pos: new THREE.Vector3(-144, 15, 91), lookAt: new THREE.Vector3(-144, 4, 150), clockOverride: 17.65 },
  { id: 'WATERFRONT', label: 'WATERFRONT (River & Boats)', pos: new THREE.Vector3(0, 7, 168), lookAt: new THREE.Vector3(130, 3, 235), clockOverride: 17.65 },
  { id: 'STADIUM', label: 'STADIUM (Arena)', pos: new THREE.Vector3(300, 55, -128), lookAt: new THREE.Vector3(323, 6, -218), clockOverride: 17.65 },
  { id: 'INDUSTRIAL', label: 'INDUSTRIAL (Yard)', pos: new THREE.Vector3(-300, 48, -135), lookAt: new THREE.Vector3(-323, 5, -218), clockOverride: 17.65 },
  { id: 'BEACH', label: 'BEACH (Sand & Palms)', pos: new THREE.Vector3(300, 18, 168), lookAt: new THREE.Vector3(335, 3, 112), clockOverride: 17.65 },
  { id: 'NIGHT', label: 'NIGHT (Neon Skyline)', pos: new THREE.Vector3(0, 5.2, 12), lookAt: new THREE.Vector3(-8, 9, -40), clockOverride: 21.3 },
];

/** Half-width in metres of the sharp shadow that follows the player. */
const NEAR_SHADOW = 15;
/** The sea goes on this far. */
const WALK_MAX_Z = 1150;
const PORT_NAMES: Record<string, string> = { ines: 'Captain Varga', femi: 'Femi', rosa: 'Rosa', sol: 'Sol the ferryman', wren: 'Wren', bram: 'Bram the keeper', kestrel: 'Kestrel', angler: 'the angler (F to fish)', jo: 'Mum' };
/** Where your feet are while you swim. */
const SWIM_Y = -1.32;
const FEET = [[0, 0], [0.16, 0], [-0.16, 0], [0, 0.16], [0, -0.16]];

/** Maps a box so its texture repeats every tw x th metres on the sides instead of stretching; the top gets plain wall. */
function facadeBox(w: number, h: number, d: number, tw: number, th: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / 4);
    if (f === 2 || f === 3) uv.setXY(i, 0.01, 0.01);
    else uv.setXY(i, uv.getX(i) * Math.max(0.5, Math.round(((f < 2 ? d : w) / tw) * 2) / 2), uv.getY(i) * (h / th));
  }
  return g;
}

/** Paving box whose slabs stay square whatever the size of the box. */
function pavedBox(w: number, h: number, d: number, tile = 8): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const pos = g.getAttribute('position');
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / 4);
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    uv.setXY(i, (f < 2 ? z : x) / tile, (f === 2 || f === 3 ? z : y) / tile);
  }
  return g;
}

/** Remembers how sharply this computer can draw, so it starts smooth next time. */
const SHARP_KEY = 'averon_sharp_';

teachSeasons();
const TINT = new THREE.Color();
/** People face one way and cameras the other. */
const TURN = new THREE.Quaternion(0, 1, 0, 0);
export class CityWorld {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private picture: Picture | null = null;
  private waterNormal!: THREE.Texture;
  private snapCam = true;
  private blinkers: THREE.Mesh[] = [];
  private blockRects: { x: number; z: number; w: number; d: number }[] = [];
  public getBlockRects(): { x: number; z: number; w: number; d: number }[] {
    return this.blockRects;
  }
  private tickerCtx: CanvasRenderingContext2D | null = null;
  private tickerTex: THREE.CanvasTexture | null = null;
  private tickerT = 0;

  // Real PMREM Environment Reflection Maps (makes metallic cars & glass towers reflect the sky!)
  private envGolden: THREE.Texture | null = null;
  private envDay: THREE.Texture | null = null;
  private envNight: THREE.Texture | null = null;
  private activeEnvMode: 'golden' | 'day' | 'night' | null = null;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private skyMat: THREE.ShaderMaterial;

  private colliders: THREE.Box3[] = [];
  /** Exact shapes and surface heights of everything you can walk on or into. */
  readonly solids = new Solids();
  private sunNear!: THREE.DirectionalLight;
  private nightLights: THREE.Light[] = [];
  private windowMaterials: THREE.MeshStandardMaterial[] = [];

  private cars: CarAgent[] = [];
  private walkers: WalkerAgent[] = [];
  private drones: DroneAgent[] = [];
  private fountain!: Fountain;
  private cafe!: CafeTerrace;

  // Animated Third-Person Player Avatar
  private playerGroup: THREE.Group;
  private playerLA!: THREE.Object3D;
  private playerRA!: THREE.Object3D;
  private playerLL!: THREE.Object3D;
  private playerRL!: THREE.Object3D;
  private playerPos = new THREE.Vector3(-25, 0.32, 20.5);
  private playerYaw = Math.PI;
  private playerVelY = 0;

  // Drivable Hero Black GT Supercar!
  private heroCarGroup!: THREE.Group;
  private heroCarPos = new THREE.Vector3(-39, 0.02, 5.6);
  private heroCarYaw = Math.PI / 2 - 0.1;
  private heroCarSpeed = 0;
  private isDriving = false;

  // Interactive Landmark Zones
  private landmarkZones = [
    { id: 'businesses' as const, label: 'Press E — Open Business Centre', pos: new THREE.Vector3(6, 0, -41), radius: 9 },
    { id: 'stocks' as const, label: 'Press E — Trade on AVERON Stock Exchange (ASX)', pos: new THREE.Vector3(36, 0, -34), radius: 9 },
    { id: 'relationships' as const, label: 'Press E — Chat with Maya Lin (Urban Architect)', pos: new THREE.Vector3(-18, 0, -24), radius: 7 },
  ];

  private keys = new Set<string>();
  private camYaw = -0.35;
  private stride = 0;
  private carPitch = 0;
  private swimming = false;
  private grounded = true;
  private camPitch = 0.14;
  /** How the player likes to see things. The pause screen changes it; the wheel, a pinch and V do too. */
  public view: ViewPrefs = viewFrom(null);
  public onView?: () => void;
  private zoom = new Zoom();
  /** Canopies and awnings: you can walk under them, but a camera inside one sees nothing else. */
  private overhangs: THREE.Box3[] = [];
  private isDragging = false;
  private dragPx = 0;
  private clickBtn = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;

  private quality: QualityPreset = 'High';
  private activeShotIdx = -1;
  private simTime = 0;

  public elevation!: ElevationSystem;
  public races!: RacesAndModsWorld;
  public vice!: ViceAtmosphere;
  private carSpeedMult = 1;
  private carGripMult = 1;

  constructor(container: HTMLElement) {
    installNearShadow();
    installLightSkip();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    container.appendChild(this.renderer.domElement);

    // Guard against Safari WebGL context loss so the canvas recovers cleanly
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#c47c72', 0.0011);
    // Rooms you are not in and cars that are not out do not need placing. They are caught up the moment they are shown.
    const scene = this.scene;
    scene.updateMatrixWorld = (force?: boolean) => { for (const o of scene.children) if (force || o.visible) o.updateMatrixWorld(force); };

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.4, 4200);

    // Pre-generate real PMREM environment reflection maps (upgraded asynchronously with photographed CC0 Poly Haven sunset!)
    try {
      this.envGolden = bakeSkyEnvironment(this.renderer, 17.7);
      this.envDay = bakeSkyEnvironment(this.renderer, 12);
      this.envNight = bakeSkyEnvironment(this.renderer, 22);
      loadPolyHavenSunsetEnv(this.renderer, (phEnv) => {
        this.envGolden = phEnv;
        if (this.activeEnvMode === 'golden') this.scene.environment = phEnv;
      });
    } catch {
      this.envGolden = null;
      this.envDay = null;
      this.envNight = null;
    }

    // Contact shadows, street reflections, sun rays, glow and grade, all in one go
    try {
      if (this.renderer.getContext().getExtension('EXT_color_buffer_float')) this.picture = new Picture(this.renderer, this.scene, this.camera);
    } catch {
      this.picture = null;
    }

    // Dynamic Gradient Sky Dome
    this.skyMat = createSkyMaterial();
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(1100, 32, 20), this.skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -1000;
    this.waterNormal = createWaterNormalTexture();
    this.scene.add(this.skyDome);


    this.sunLight = new THREE.DirectionalLight('#ffb570', 3.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 760;
    const d = 125;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.12;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.sunLight.shadow.autoUpdate = false;
    {
      const n = (this.sunNear = new THREE.DirectionalLight('#ffffff', 0));
      n.castShadow = true;
      n.shadow.mapSize.set(2048, 2048);
      const c = n.shadow.camera;
      c.near = 10; c.far = 700; c.left = c.bottom = -NEAR_SHADOW; c.right = c.top = NEAR_SHADOW;
      n.shadow.bias = -0.00012;
      n.shadow.normalBias = 0.03;
      this.scene.add(n, n.target);
    }

    this.hemiLight = new THREE.HemisphereLight('#9ab8f2', '#3a4660', 1.15);
    this.scene.add(this.hemiLight);

    // Build Rich World
    this.buildGroundRoadsAndPlaza();
    this.buildHeroLandmarksAndSkyline();
    this.buildFountainAndCafeTerrace();
    this.buildStreetFurnitureAndTrees();
    this.buildCityBlocks();
    this.buildParkAndWaterfront();
    this.buildOuterDistricts();
    this.buildVenueStrip();
    this.homes = new HomesDistrict(this.scene, this.windowMaterials, this.colliders, this.blockRects);
    this.homes.build();
    this.gpsBeacon = new Beacon(this.scene, '#facc15');
    const preMega = new Set(this.scene.children);
    const mega = buildMegaCity(this.scene, this.windowMaterials, this.colliders, this.solids);
    const megaObjs = this.scene.children.filter((o) => !preMega.has(o));
    this.megaRects = mega.rects;
    this.megaUpdate = mega.update;
    this.street = mega.street;
    this.traffic = mega.traffic;
    {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(8000, 3000), createWaterMaterial('#0a5f86', this.waterNormal, 22, 176));
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, 0.02, 316 + 1500);
      sea.userData.solid = false;
      this.scene.add(sea);
    }
    this.buildTrafficLights();
    this.buildStreetLife();
    this.port = new Port({
      scene: this.scene, solids: this.solids, key: (c) => this.keys.has(c),
      addLamp: (x, y, z, color, power, range) => { const l = new THREE.PointLight(color, power, range, 1.4); l.position.set(x, y, z); this.scene.add(l); this.nightLights.push(l); },
    });
    this.port.onBump = (v) => { this.addShake(Math.min(0.3, v * 0.02)); this.onBoatBump?.(v); };
    this.port.onFerry = (where) => { const p = Port.LAND[where]; this.putAshore(p.x, 0.55, p.z); this.onFerry?.(where); };
    const lampAt = (x: number, y: number, z: number, color: string, power: number, range: number): void => { const l = new THREE.PointLight(color, power, range, 1.4); l.position.set(x, y, z); this.scene.add(l); this.nightLights.push(l); };
    this.out = new Outlands({ scene: this.scene, solids: this.solids, addLamp: lampAt });
    this.air = new Flight({
      scene: this.scene, key: (c) => this.keys.has(c), bounds: FAR_SKY,
      floor: (x, z, y) => this.solids.floorAt(x, z, y),
      solid: (x, y, z, rad) => this.collidesAt(x, y, z, rad),
    });
    this.traffic.horn = (x, z) => { const far = Math.hypot(x - this.focusX, z - this.focusZ); if (far < 60) playAt('horn', far, this.panOf(x, z)); };
    const { near, take } = this.traffic;
    this.traffic.near = (x, z, rad, only) => near(x, z, rad, only) ?? this.out.near(x, z, rad);
    this.traffic.take = (x, z, rad) => take(x, z, rad) ?? this.out.take(x, z, rad);
    this.batchScenery([...this.homes.changing, ...megaObjs, this.port.root, this.out.root]);
    this.buildRain();
    this.carFx = new CarFx(this.scene);
    this.crashScene = new CrashScene(this.scene, (x, z, y) => this.solids.floorAt(x, z, y, 1.2) ?? y, (e, k) => this.onSceneEvent?.(e, k));
    {
      const f = this.crashScene;
      const pos = new THREE.Vector3();
      this.lights.sources.push({ get pos() { return pos.copy(f.fireGroup.position).setY(f.fireGroup.position.y + 2.2); }, color: new THREE.Color('#ff7a2a'), get intensity() { return f.fireGroup.visible ? f.fireLight.intensity : 0; }, distance: 18, decay: 1.6, night: false });
    }
    this.buildAmbientTrafficAndCrowd();
    this.dressBoulevard();
    this.elevation = new ElevationSystem(this.scene, this.solids);
    this.races = new RacesAndModsWorld(this.scene);
    this.vice = new ViceAtmosphere(this.scene);
    if (this.heroCarGroup) this.vice.attachToCar(this.heroCarGroup);
    this.planWalks();

    // Animated Player Avatar
    const av = this.createPedestrian(4, true);
    this.playerGroup = av.group;
    this.playerLA = av.leftArm;
    this.playerBody = av.body; this.playerHead = av.head;
    this.playerRA = av.rightArm;
    this.playerLL = av.leftLeg;
    this.playerRL = av.rightLeg;
    this.guns.attach(av.group, av.body);
    this.playerGroup.position.copy(this.playerPos);
    this.scene.add(this.playerGroup);

    this.bindInputs();
    this.updateLightingForClockTime(17.65);
  }

  public setVirtualKey(code: string, down: boolean): void {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  /** The Fire button on a touch screen: raise it and shoot while held. */
  public trigger(down: boolean): void {
    if (down && !this.armedNow()) return;
    this.guns.aiming = down;
    if (down) this.guns.press(); else this.guns.release();
  }

  public addLookDelta(dx: number, dy: number): void {
    if (this.activeShotIdx >= 0) return;
    this.lookBy(dx * this.lookSpeed, dy * this.lookSpeed);
  }

  /** Round and up and down, on foot or at the wheel. */
  private lookBy(dx: number, dy: number): void {
    if (this.view.flip) dy = -dy;
    if (this.isDriving) {
      this.lookRound = THREE.MathUtils.euclideanModulo(this.lookRound - dx * 0.0055 + Math.PI, Math.PI * 2) - Math.PI;
      this.lookIdle = 0;
      if (this.driveBy) this.drivePitch = THREE.MathUtils.clamp(this.drivePitch - dy * 0.0032, -0.3, 0.3);
      else this.lookTilt = THREE.MathUtils.clamp(this.lookTilt + dy * 0.0036, -0.3, 1);
      return;
    }
    this.camYaw -= dx * 0.0055;
    const eyes = this.throughEyes, lo = eyes ? -1.3 : -0.5, hi = eyes ? 1.3 : 1.15;
    this.camPitch = Math.max(lo, Math.min(hi, this.camPitch + dy * 0.0045));
  }

  /** What the camera is following just now. */
  private get place(): Place { return this.port.mode !== 'ashore' || this.air.flying ? 'craft' : this.isDriving ? 'car' : 'foot'; }
  private get throughEyes(): boolean { return this.view.eyes && this.place === 'foot' && !this.stage && !this.scenes.busy && !this.jailCam; }
  /** Your arms and the gun in them, seen from where you are. */
  private hands = new OwnHands();
  /** The gun was held this frame, not put aside for something else. */
  private holding = false;

  public nextView(): string {
    const name = nextView(this.view, this.place);
    this.camPitch = Math.max(-0.5, Math.min(1.15, this.camPitch));
    this.onView?.();
    return name;
  }
  public viewName(): string { return viewName(this.view, this.place); }

  /** Closer (minus) or further (plus). */
  public zoomBy(amount: number): void {
    if (this.activeShotIdx >= 0 || this.intro) return;
    const eyes = this.view.eyes;
    this.zoom.by(this.view, this.place, amount);
    if (eyes !== this.view.eyes) this.camPitch = Math.max(-0.5, Math.min(1.15, this.camPitch));
    this.onView?.();
  }

  /** Time is stopped, but the camera is being set up: show what it would look like. */
  public tryView(): void {
    if (this.activeShotIdx < 0 && !this.intro && !this.cine && !this.stage && !this.jailCam && !this.sprawl && !this.boarding.on) {
      if (this.port.mode !== 'ashore') this.boatFrame(0);
      else if (this.air.flying) this.flightFrame(0);
      else if (this.isDriving) this.driveCam(Math.abs(this.heroCarSpeed));
      else this.footCam();
      this.handsBack();
    }
    this.renderStill();
  }

  public applyCarMods(garage: GarageState): void {
    const perf = getCarPerfMultipliers(garage);
    this.carSpeedMult = perf.speedMult;
    this.carGripMult = perf.gripMult;
    if (this.heroCarGroup) this.races.applyCarMods(this.heroCarGroup, garage);
  }

  public getWeatherName(): string {
    return this.weather;
  }

  public getHeroCarPos(): THREE.Vector3 {
    return this.heroCarPos;
  }

  public isDrivingCar(): boolean {
    return this.isDriving;
  }

  /** Valet delivers the player's own tuned car cleanly to the curb beside them. */
  public deliverCarToCurb(): boolean {
    if (this.interiorId || this.isDriving) return false;
    const base = this.playerPos;
    const offsets: [number, number][] = [
      [4.2, 0], [-4.2, 0], [0, 4.2], [0, -4.2], [5.8, 3.2], [-5.8, -3.2],
    ];
    for (const [ox, oz] of offsets) {
      const tx = base.x + ox;
      const tz = base.z + oz;
      const fl = this.solids.floorAt(tx, tz, base.y + 0.5, 1.5);
      if (fl !== null && !this.collidesAt(tx, fl, tz, 1.45)) {
        this.heroCarPos.set(tx, fl + 0.02, tz);
        this.heroCarYaw = this.playerYaw;
        this.heroCarSpeed = 0;
        this.heroCarGroup.position.copy(this.heroCarPos);
        this.heroCarGroup.rotation.set(0, this.heroCarYaw, 0, 'YXZ');
        if (this.ownCar) {
          this.ownCar.pos.copy(this.heroCarPos);
          this.ownCar.yaw = this.heroCarYaw;
        }
        return true;
      }
    }
    return false;
  }

  /** Weld the old centre's thousands of props together, and hand every lamp to the light pool. */
  /** Send everyone round the walls, benches and planters instead of through them. */
  private planWalks(): void {
    const done = new Map<THREE.Vector3[], THREE.Vector3[]>();
    for (const w of this.walkers) {
      let route = done.get(w.waypoints);
      if (!route) {
        route = [];
        w.waypoints.forEach((p, i) => {
          const q = w.waypoints[(i + 1) % w.waypoints.length], way = this.solids.walk(p.x, p.z, q.x, q.z);
          for (const s of way.length > 1 ? way.slice(0, -1) : [p]) route!.push(new THREE.Vector3(s.x, p.y, s.z));
        });
        done.set(w.waypoints, route);
      }
      let near = 0;
      route.forEach((p, i) => { if (p.distanceToSquared(w.pos) < route![near].distanceToSquared(w.pos)) near = i; });
      if (this.solids.blocked(w.pos.x, w.pos.z, 0.32, 0.3)) w.pos.copy(route[near]);
      w.waypoints = route;
      w.currentIdx = near;
    }
  }

  private batchScenery(extra: THREE.Object3D[]): void {
    const skip = new Set<THREE.Object3D>([...extra, this.skyDome, ...this.blinkers, ...this.cars.map((c) => c.group), ...this.staff.map((q) => q.group), ...this.walkers.map((w) => w.group), ...this.drones.map((q) => q.group)]);
    this.solids.collect(this.scene, skip);
    this.shady = new Shady({ // needs to know where the walls are
      scene: this.scene, solids: this.solids,
      gait: (h, swing) => this.applyGait(h.leftArm, h.rightArm, h.leftLeg, h.rightLeg, swing),
      say: (who, text) => { if (!this.chatterOut && !this.interiorId) this.chatterOut = { who, text }; },
      police: (x, z, r) => this.policeNear(x, z, r),
      addLamp: (x, y, z, color, power, range) => { const l = new THREE.PointLight(color, power, range, 1.4); l.position.set(x, y, z); this.scene.add(l); this.nightLights.push(l); },
    });
    skip.add(this.shady.root);
    // Everything lying flat shows shadows, and everything standing up throws one
    const bb = new THREE.Box3(), sz = new THREE.Vector3();
    const lit = (o: THREE.Object3D): void => {
      if (skip.has(o) || o instanceof THREE.LOD) return;
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.material instanceof THREE.MeshStandardMaterial && !o.material.transparent) {
        bb.setFromObject(o).getSize(sz);
        if (sz.y < 1.5) o.receiveShadow = true;
        if (sz.y > 0.3 && sz.y < 12 && bb.min.y < 6) o.castShadow = true;
      }
      for (const c of o.children) lit(c);
    };
    for (const o of this.scene.children) lit(o);
    const keep = new Set<THREE.Material>(this.windowMaterials);
    for (const q of this.signalLamps) for (const m of [q.r, q.a, q.g]) keep.add(m);
    this.batchInfo = batchStatic(this.scene, skip, keep);
    const copies: THREE.InstancedMesh[] = [];
    this.scene.traverse((o) => { if (o instanceof THREE.InstancedMesh && o.userData.lift) copies.push(o); });
    this.loose = this.makeLoose(copies);
    this.lights = new LightPool(this.scene, 10);
    this.lights.sources = [...this.nightLights.map((l) => toSource(l as THREE.PointLight, true)), this.torch];
    for (const l of this.nightLights) l.removeFromParent();
    this.nightLights = [];
  }
  public loose!: Loose;
  public onHands: (title: string, text: string) => void = () => {};
  private makeLoose(copies: THREE.InstancedMesh[]): Loose {
    return new Loose({
      scene: this.scene,
      player: () => ({ x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z, yaw: this.playerYaw }),
      strength: () => this.crime.strength, health: () => this.myHealth,
      room: () => (this.interiorId ? this.interiors.get(this.interiorId) ?? null : null),
      floor: (x, z, from) => { const d = this.interiorId ? this.interiors.get(this.interiorId) : null; return d ? d.solids.floorAt(x, z, from, 0.02) ?? 0.02 : this.solids.floorAt(x, z, from, 0.02); },
      blocked: (x, y, z, r) => { const d = this.interiorId ? this.interiors.get(this.interiorId) : null; return d ? x < d.bounds.minX || x > d.bounds.maxX || z < d.bounds.minZ || z > d.bounds.maxZ || d.solids.blocked(x, z, y, r, 0.2, 0.05) : this.solids.blocked(x, z, y, r, 0.2, 0.05) || !!(y < 1.3 && this.street.carContact(x, z, 0.1)); },
      clear: (b) => { const d = this.interiorId ? this.interiors.get(this.interiorId) : null; (d ? d.solids : this.solids).lift(b); for (const c of [...(d ? [...d.colliders, ...(d.hard ?? [])] : this.colliders)]) if (b.clone().expandByScalar(0.12).containsBox(new THREE.Box3(new THREE.Vector3(c.min.x, b.min.y, c.min.z), new THREE.Vector3(c.max.x, b.max.y, c.max.z)))) { c.min.y = -999; c.max.y = -998; } },
      strike: (x, y, z, dmg, yaw) => { if (y > this.playerPos.y + 2.1) return false; const jo = this.inJail && this.interiors.get('greywater')!.origin; return jo ? this.jail!.clobber(x - jo.x, z - jo.z, dmg, yaw) : this.interiorId ? false : this.crime.clobber(x, z, dmg, yaw); },
      say: (t, m) => this.onHands(t, m), shake: (v) => this.addShake(v),
    }, copies);
  }
  /** Kept up to date by the game, for what you can lift. */
  public myHealth = 100;
  /** The pick-up button. */
  public handle(): void { if (this.shackled || this.frozen || this.cine || this.isDriving || this.sprawl || this.boarding.on || this.swimming || this.scenes.busy || this.impLocked || this.port.mode !== 'ashore' || this.air.flying || (this.heist.live && !this.loose.held)) return; if (this.guns.gun) this.selectWeapon(null); this.loose.press(this.me); }
  public batchInfo = { before: 0, after: 0 };
  private lights!: LightPool;
  /** One the police bring with them. */
  private torch: LightSource = { pos: new THREE.Vector3(), color: new THREE.Color('#e8efff'), intensity: 0, distance: 9, decay: 1.4, night: false };
  private interiorLights = new Map<string, LightSource[]>();
  private fps = 60;
  private shadowTick = 0;
  private shadowX = 1e6;
  private shadowZ = 1e6;

  /** Turn a per-frame smoothing factor (tuned at 60 fps) into one that feels the same at any frame rate. */
  private ease(f: number): number {
    return 1 - Math.pow(1 - f, this.frameDt * 60);
  }
  private frameDt = 1 / 60;

  public getFps(): number {
    return this.fps;
  }

  private rungs: number[] = [1];
  private smooth = new Smooth(1, 0);

  /** Tracks the frame rate, and draws the scene a little smaller or sharper so it stays smooth. */
  public tuneResolution(frameSec: number): void {
    if (frameSec <= 0 || frameSec > 0.5) return;
    this.fps += (1 / frameSec - this.fps) * 0.06;
    if (!this.smooth.feed(frameSec)) return;
    try { localStorage.setItem(SHARP_KEY + this.quality, String(this.rungs[this.smooth.step])); } catch { /* storage can be unavailable */ }
    this.applyResolution();
  }

  private get usesPicture(): boolean { return !!this.picture && this.quality !== 'Low'; }

  /** The canvas stays put (resizing it makes a flicker); only the scene behind it changes size. */
  private applyResolution(): void {
    const r = this.rungs[this.smooth.step], screen = Math.min(window.devicePixelRatio, this.quality === 'High' ? 2 : 1.5);
    const canvas = this.usesPicture ? screen : r;
    if (Math.abs(this.renderer.getPixelRatio() - canvas) > 0.001) this.renderer.setPixelRatio(canvas);
    this.picture?.setSize(window.innerWidth * r, window.innerHeight * r);
  }

  private draw(): void {
    if (this.usesPicture) { this.picture!.room = !!this.interiorId; this.picture!.render(); }
    else this.renderer.render(this.scene, this.camera);
  }

  private overhang(x: number, y: number, z: number, w: number, h: number, d: number): void { this.overhangs.push(new THREE.Box3(new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2), new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2))); }

  private addSolidBox(mesh: THREE.Object3D): void {
    mesh.updateMatrixWorld(true);
    this.colliders.push(new THREE.Box3().setFromObject(mesh));
  }

  private buildGroundRoadsAndPlaza(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(8000, 4000 - LAND_Z), // the country to the north has ground of its own
      new THREE.MeshStandardMaterial({ color: '#2b4730', roughness: 0.9, metalness: 0.02 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.08, (4000 + LAND_Z) / 2);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Rolling perimeter hills
    const hillMat = new THREE.MeshStandardMaterial({ color: '#2b4238', roughness: 0.94 });
    for (const hl of [
      { x: -1750, z: -400, r: 380, h: 190 },
      { x: -1700, z: -1300, r: 420, h: 220 },
      { x: 1750, z: -1200, r: 400, h: 200 },
      { x: 1780, z: -150, r: 360, h: 170 },
      { x: -1800, z: 300, r: 340, h: 150 },
    ]) {
      const hg = new THREE.PlaneGeometry(hl.r * 2.6, hl.r * 2.6, 44, 44);
      hg.rotateX(-Math.PI / 2);
      const hp = hg.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < hp.count; i++) {
        const x = hp.getX(i), z = hp.getZ(i), q = Math.hypot(x, z) / hl.r;
        const wx = (x + hl.x) * 0.013, wz = (z + hl.z) * 0.013;
        const n = Math.sin(wx + Math.sin(wz * 1.7) * 1.3) * Math.cos(wz * 1.2) * 0.5 + Math.sin(wx * 2.7 + wz * 2.1) * 0.25 + Math.sin(wx * 6.1 - wz * 5.3) * 0.1;
        hp.setY(i, Math.max(0, Math.exp(-q * q * 2.4) * (1 + n * 0.55) - 0.07) * hl.h * 0.8 - 0.5);
      }
      hg.computeVertexNormals();
      const hm = new THREE.Mesh(hg, hillMat);
      hm.position.set(hl.x, 0, hl.z);
      this.scene.add(hm);
    }

    // Glossy Wet Reflective Asphalt Boulevard (reflects PMREM sunset & neon!)
    const { map: roadMap, roughnessMap: roadRough } = createWetAsphaltTextures();
    roadMap.repeat.set(34, 1);
    roadRough.repeat.set(34, 1);
    const phRoad = loadPolyHavenAsphalt(34, 1);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadMap,
      normalMap: phRoad?.normalMap ?? undefined,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: roadRough,
      roughness: 0.16,
      metalness: 0.3,
      envMapIntensity: 1.4,
    });
    addDamp(roadMat, 0.9, 1);
    addAsphalt(roadMat);
    const crossMat = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.3, envMapIntensity: 1.35 });
    addDamp(crossMat, 0.9, 1);
    addAsphalt(crossMat);
    const mainRoad = new THREE.Mesh(new THREE.PlaneGeometry(900, 26), roadMat);
    mainRoad.rotation.x = -Math.PI / 2;
    mainRoad.position.set(0, 0.01, 0);
    mainRoad.receiveShadow = true;
    this.scene.add(mainRoad);

    const crossRoadMap = roadMap.clone();
    crossRoadMap.needsUpdate = true;
    crossRoadMap.repeat.set(22, 1);
    const crossRoad = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 22),
      crossMat
    );
    crossMat.map = crossRoadMap;
    crossRoad.rotation.x = -Math.PI / 2;
    crossRoad.rotation.z = Math.PI / 2;
    crossRoad.position.set(-44, 0.005, -20);
    // Extra avenues so the bigger city has a real street grid
    for (const ax of [-240, 240]) {
      const av = new THREE.Mesh(new THREE.PlaneGeometry(600, 22), crossRoad.material);
      av.rotation.x = -Math.PI / 2;
      av.rotation.z = Math.PI / 2;
      av.position.set(ax, 0.005, -20);
      av.receiveShadow = true;
      this.scene.add(av);
    }
    const southRoad = new THREE.Mesh(new THREE.PlaneGeometry(900, 16), roadMat);
    southRoad.rotation.x = -Math.PI / 2;
    southRoad.position.set(0, 0.006, 80);
    southRoad.receiveShadow = true;
    this.scene.add(southRoad);
    crossRoad.receiveShadow = true;
    this.scene.add(crossRoad);

    // Crisp White Zebra Crossings
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#d6d6cf', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    addAsphalt(stripeMat, { manholes: false });
    const bars: THREE.BufferGeometry[] = [];
    for (const cx of [-30, 34]) for (let z = -10.4; z <= 10.5; z += 1.3) bars.push(new THREE.PlaneGeometry(4.2, 0.62).rotateX(-Math.PI / 2).translate(cx, 0.016, z));
    const zebra = new THREE.Mesh(mergeGeometries(bars)!, stripeMat);
    zebra.receiveShadow = true;
    this.scene.add(zebra);

    // Wet Stone Sidewalks & Central Plaza (photorealistic travertine PBR albedo + baked normal map!)
    const stoneTex = createStonePavingTexture();
    const vicePaving = loadVicePavingTextures();
    const plazaMat = new THREE.MeshStandardMaterial({
      map: vicePaving?.map ?? stoneTex,
      normalMap: vicePaving?.normalMap ?? undefined,
      normalScale: new THREE.Vector2(0.88, 0.88),
      bumpMap: vicePaving ? undefined : stoneTex,
      bumpScale: 1.2,
      roughness: 0.24,
      metalness: 0.16,
      envMapIntensity: 1.32,
    });
    addDamp(plazaMat, 0.82, 1.08);

    const southWalk = new THREE.Mesh(pavedBox(420, 0.36, 18), plazaMat);
    southWalk.position.set(0, 0.14, 22);
    southWalk.receiveShadow = true;
    this.scene.add(southWalk);

    const northPlaza = new THREE.Mesh(pavedBox(116, 0.36, 64), plazaMat);
    northPlaza.position.set(8, 0.14, -44);
    northPlaza.receiveShadow = true;
    this.scene.add(northPlaza);

    // Illuminated Glass Skybridge crossing Starter Boulevard at X = 26, Y = 11.5!
    const steelMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.78, roughness: 0.26 });
    const bridgeGlass = new THREE.MeshStandardMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.42, metalness: 0.65, roughness: 0.1 });
    const bridgeFloor = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.7, 30), steelMat);
    bridgeFloor.position.set(26, 11.2, 0);
    bridgeFloor.castShadow = true;
    this.scene.add(bridgeFloor);
    const bridgeTube = new THREE.Mesh(new THREE.BoxGeometry(6.2, 4.2, 29.6), bridgeGlass);
    bridgeTube.position.set(26, 13.6, 0);
    this.scene.add(bridgeTube);
    const bridgeLed = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.25, 30.2), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
    bridgeLed.position.set(26, 10.8, 0);
    this.scene.add(bridgeLed);
    for (const pz of [-15.2, 15.2]) {
      const col = new THREE.Mesh(new THREE.LatheGeometry([[1.12, 0], [1.12, 0.5], [0.96, 0.62], [0.9, 0.7], [0.88, 3.55], [0.85, 3.58], [0.85, 3.64], [0.88, 3.67], [0.88, 6.9], [0.85, 6.93], [0.85, 6.99], [0.88, 7.02], [0.9, 9.6], [1.3, 10.5], [1.6, 11.1]].map(([r, y]) => new THREE.Vector2(r, y)), 28), new THREE.MeshStandardMaterial({ color: '#b9b7b0', roughness: 0.75 }));
      col.castShadow = col.receiveShadow = true;
      col.position.set(26, 0, pz);
      col.userData.solid = false;
      this.scene.add(col);
      this.solids.cyl(26, pz, 1.15, 0, 11.2);
    }

    // Hero Elevated Flyover on Left Skyline (Y = 14, Z = -96)
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#737d8c', roughness: 0.72 });
    const flyDeck = new THREE.Mesh(new THREE.BoxGeometry(270, 1.4, 16), concreteMat);
    flyDeck.position.set(-55, 14, -96);
    flyDeck.castShadow = true;
    flyDeck.receiveShadow = true;
    this.scene.add(flyDeck);

    const flyGlow = new THREE.Mesh(new THREE.BoxGeometry(266, 0.28, 0.4), new THREE.MeshBasicMaterial({ color: '#ffd080' }));
    flyGlow.position.set(-55, 13.2, -88.2);
    this.scene.add(flyGlow);

    for (const px of [-150, -105, -60, -15, 30]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, 14, 4.4), concreteMat);
      pier.position.set(px, 7, -96);
      pier.castShadow = true;
      this.scene.add(pier);
      this.addSolidBox(pier);
    }
  }

  private shopMat!: THREE.MeshStandardMaterial;

  /** Ground-floor strip cut from the shopfront texture, for boxes thinner or shorter than a whole podium. */
  private shopWindow(w: number, h: number, d: number): THREE.BufferGeometry {
    const g = facadeBox(w, h, d, 20, 10);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) if (uv.getY(i) > 0.02) uv.setY(i, 0.45);
    return g;
  }

  private buildHeroLandmarksAndSkyline(): void {
    const marbleMat = new THREE.MeshStandardMaterial({ color: '#e2dfd7', roughness: 0.38, metalness: 0.1 });
    const darkGlassMat = new THREE.MeshStandardMaterial({
      color: '#1e3a5f',
      roughness: 0.12,
      metalness: 0.75,
      emissive: '#24435f',
      emissiveIntensity: 0.35,
      envMapIntensity: 1.4,
    });
    this.windowMaterials.push(darkGlassMat);
    const podiumGrey = new THREE.MeshStandardMaterial({ color: '#8b9099', roughness: 0.8 });
    const shopTex = createShopfrontTextures();
    this.shopMat = new THREE.MeshStandardMaterial({ map: shopTex.map, emissiveMap: shopTex.emissiveMap, roughnessMap: shopTex.ormMap, metalnessMap: shopTex.ormMap, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.7, roughness: 1, metalness: 1 });
    this.windowMaterials.push(this.shopMat);

    // 1. BUSINESS CENTRE Colonnade Building
    const bcTex = createSkyscraperFacadeTextures(5, '#a9b4bd', 8, 10);
    const bcMat = new THREE.MeshStandardMaterial({ map: bcTex.map, emissiveMap: bcTex.emissiveMap, roughnessMap: bcTex.ormMap, metalnessMap: bcTex.ormMap, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.75, roughness: 1, metalness: 1 });
    this.windowMaterials.push(bcMat);
    const bcCore = new THREE.Mesh(facadeBox(44, 24, 22, 22, 40), bcMat);
    bcCore.position.set(6, 12, -58);
    bcCore.castShadow = true;
    bcCore.receiveShadow = true;
    this.scene.add(bcCore);
    this.addSolidBox(bcCore);

    const bcRoof = new THREE.Mesh(new THREE.BoxGeometry(48, 2.2, 26), marbleMat);
    bcRoof.position.set(6, 24.8, -56);
    this.scene.add(bcRoof);
    // Cornice line, bronze entrance with glazed doors, and steps up from the plaza
    const bronze = new THREE.MeshStandardMaterial({ color: '#5b4630', roughness: 0.4, metalness: 0.6 });
    const lobby = new THREE.MeshStandardMaterial({ color: '#2b3a44', emissive: '#ffc987', emissiveIntensity: 0.6, roughness: 0.12, metalness: 0.4 });
    this.windowMaterials.push(lobby);
    const put = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material): void => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.receiveShadow = true;
      this.scene.add(b);
    };
    put(48.8, 0.5, 26.8, 6, 23.5, -56, marbleMat);
    put(48.6, 0.4, 26.6, 6, 26.1, -56, marbleMat);
    put(13, 6.4, 0.5, 6, 3.4, -46.9, bronze);
    for (const dx of [-4.6, -1.55, 1.55, 4.6]) {
      put(2.7, 5.4, 0.2, 6 + dx, 3.1, -46.6, lobby);
      put(0.1, 1.3, 0.12, 6 + dx + (dx < 0 ? 1.05 : -1.05), 2.4, -46.44, marbleMat);
    }
    put(14.5, 0.35, 3, 6, 6.8, -45.9, bronze);
    // Rooftop: skylight and plant, seen from the towers and the title screen
    put(16, 1.6, 8, 0, 26.9, -57, lobby);
    for (const [ax, az] of [[17, -61], [21, -61], [17, -55]]) { put(3, 1.8, 3, ax, 26.9, az, podiumGrey); put(2.2, 0.3, 2.2, ax, 27.9, az, bronze); }

    for (let i = -3; i <= 3; i++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 22, 14), marbleMat);
      col.position.set(6 + i * 6.5, 11, -44.5);
      col.castShadow = true;
      this.scene.add(col);
      this.addSolidBox(col);
      put(2.6, 0.7, 2.6, 6 + i * 6.5, 0.6, -44.5, marbleMat);
      put(2.5, 0.8, 2.5, 6 + i * 6.5, 21.9, -44.5, marbleMat);
    }
    const bcSign = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 4.4),
      new THREE.MeshBasicMaterial({ map: createSignTexture('BUSINESS CENTRE', 'PRESS E TO MANAGE ENTERPRISES', '#0f172a', '#f8fafc', '#38bdf8') })
    );
    bcSign.position.set(6, 21.6, -42.8);
    this.scene.add(bcSign);

    // 2. SHOPPING DISTRICT & ASX Arcade (Right side of plaza)
    const arcTex = createSkyscraperFacadeTextures(29, '#5d5280', 6, 10, 'deco');
    const arcadeMat = new THREE.MeshStandardMaterial({ map: arcTex.map, emissiveMap: arcTex.emissiveMap, roughnessMap: arcTex.ormMap, metalnessMap: arcTex.ormMap, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.6, roughness: 1, metalness: 1 });
    this.windowMaterials.push(arcadeMat);
    const arcBase = new THREE.Mesh(this.shopWindow(24.4, 4.5, 36.4), this.shopMat);
    arcBase.position.set(52.35, 2.5, -36);
    this.scene.add(arcBase);
    put(25, 0.7, 37, 52, 20.2, -36, podiumGrey);
    for (const [ax, az] of [[48, -44], [55, -30], [55, -42]]) put(4, 1.8, 3, ax, 21.2, az, podiumGrey);
    const shopBody = new THREE.Mesh(
      facadeBox(24, 20, 36, 18, 40),
      arcadeMat
    );
    shopBody.position.set(52, 10, -36);
    shopBody.castShadow = true;
    this.scene.add(shopBody);
    this.addSolidBox(shopBody);

    // Warm glowing ground-floor shopfront windows + fabric awnings
    for (const sz of [-46, -36, -26]) {
      const win = new THREE.Mesh(this.shopWindow(0.3, 5.2, 7.6), this.shopMat);
      win.position.set(39.9, 3.0, sz);
      this.scene.add(win);
      const awn = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.35, 8.2),
        new THREE.MeshStandardMaterial({ color: sz === -36 ? '#a855f7' : '#0ea5e9', roughness: 0.7 })
      );
      awn.position.set(38.7, 5.8, sz);
      awn.rotation.z = 0.25;
      this.scene.add(awn);
      this.overhang(38.7, 5.8, sz, 2.6, 0.9, 8.2);
    }

    ['#a855f7', '#38bdf8', '#f472b6'].forEach((col, i) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 36.4), new THREE.MeshBasicMaterial({ color: col }));
      strip.position.set(39.8, 13.5 + i * 2.1, -36);
      this.scene.add(strip);
    });
    const shopSign = new THREE.Mesh(
      new THREE.PlaneGeometry(19, 5.4),
      new THREE.MeshBasicMaterial({ map: createSignTexture('SHOPPING & ASX', 'PRESS E TO TRADE STOCKS', '#1a1033', '#f5d0fe', '#c084fc') })
    );
    shopSign.rotation.y = -Math.PI / 2;
    shopSign.position.set(39.7, 9.6, -36);
    this.scene.add(shopSign);

    // 3. AVERON Signature Billboard Tower (Left Skyline)
    const avFacade = createSkyscraperFacadeTextures(77, '#6f8aa6', 7, 14);
    const avTowerMat = new THREE.MeshStandardMaterial({
      map: avFacade.map,
      emissiveMap: avFacade.emissiveMap,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.8,
      roughnessMap: avFacade.ormMap,
      metalnessMap: avFacade.ormMap,
      roughness: 1,
      metalness: 1,
    });
    this.windowMaterials.push(avTowerMat);
    const avTower = new THREE.Mesh(facadeBox(28, 122, 26, 24, 56), avTowerMat);
    avTower.position.set(-72, 61, -118);
    avTower.castShadow = true;
    this.scene.add(avTower);
    this.addSolidBox(avTower);

    const cyanLedMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    for (const sx of [-14.2, 14.2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 122, 0.45), cyanLedMat);
      rail.position.set(-72 + sx, 61, -104.8);
      this.scene.add(rail);
    }
    const avBillboard = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 9.5),
      new THREE.MeshBasicMaterial({ map: createSignTexture('AVERON', 'GLOBAL ENTERPRISE TOWER', '#0b162c', '#ffffff', '#38bdf8') })
    );
    avBillboard.position.set(-72, 94, -104.6);
    this.scene.add(avBillboard);

    // 4. 360-Degree Metropolitan Skyscraper Ring (stepped towers with mullions, podiums, spires & beacons!)
    const skylineSpecs = [
      { x: -165, z: -155, w: 28, d: 26, h: 112, tone: '#1e3556', accent: '#38bdf8' },
      { x: -120, z: -162, w: 30, d: 26, h: 136, tone: '#2d3b4e', accent: '#f5b942' },
      { x: -14, z: -158, w: 32, d: 28, h: 150, tone: '#1c3254', accent: '#38bdf8' },
      { x: 26, z: -164, w: 30, d: 26, h: 132, tone: '#22454c', accent: '#38bdf8' },
      { x: 76, z: -156, w: 28, d: 26, h: 116, tone: '#263448', accent: '#f472b6' },
      { x: 126, z: -150, w: 30, d: 26, h: 102, tone: '#1f3658', accent: '#38bdf8' },
      { x: 115, z: -85, w: 28, d: 28, h: 90, tone: '#2c384a', accent: '#f5b942' },
      { x: 120, z: -41, w: 26, d: 26, h: 78, tone: '#1e3758', accent: '#38bdf8' },
      { x: 118, z: 48, w: 28, d: 26, h: 88, tone: '#24454a', accent: '#38bdf8' },
      { x: 125, z: 108, w: 30, d: 28, h: 106, tone: '#263246', accent: '#c084fc' },
      { x: 178, z: -70, w: 34, d: 32, h: 128, tone: '#1b3152', accent: '#38bdf8' },
      { x: 178, z: 44, w: 32, d: 30, h: 116, tone: '#2f3b4e', accent: '#f5b942' },
      { x: -125, z: -64, w: 28, d: 28, h: 96, tone: '#1f3658', accent: '#38bdf8' },
      { x: -128, z: 48, w: 28, d: 26, h: 86, tone: '#2f3d52', accent: '#f5b942' },
      { x: -182, z: -70, w: 34, d: 32, h: 130, tone: '#223f48', accent: '#38bdf8' },
      { x: -182, z: 44, w: 32, d: 30, h: 118, tone: '#283346', accent: '#f472b6' },
      { x: -16, z: 104, w: 30, d: 24, h: 96, tone: '#1d3454', accent: '#f5b942' },
      { x: 34, z: 103, w: 28, d: 24, h: 90, tone: '#24424a', accent: '#38bdf8' },
    ];

    const spireMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.78, roughness: 0.25 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const podiumMat = new THREE.MeshStandardMaterial({ color: '#7f8289', roughness: 0.7 });

    // Cache 4 shared skyscraper facade materials (cuts VRAM by ~80% & prevents Safari WebGL startup freeze!)
    const sharedFacadeTones = ['#7fa0b6', '#efe9dd', '#8fb8b8', '#f0c4a8'];
    const towerStyle = ['glass', 'stucco', 'glass', 'stucco'] as const;
    const sharedSkylineMats = sharedFacadeTones.map((tone, idx) => {
      const { map, emissiveMap, ormMap } = createSkyscraperFacadeTextures(idx + 11, tone, 7, 14, towerStyle[idx]);
      const mat = new THREE.MeshStandardMaterial({
        map,
        emissiveMap,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.75,
        roughnessMap: ormMap,
        metalnessMap: ormMap,
        roughness: 1,
        metalness: 1,
        envMapIntensity: 1.3,
      });
      addTowerGlass(mat, 7, 14);
      this.windowMaterials.push(mat);
      return mat;
    });

    skylineSpecs.forEach((sp, i) => {
      const mat = sharedSkylineMats[i % sharedSkylineMats.length];

      const mainH = sp.h * 0.84;
      const shaft = new THREE.Mesh(facadeBox(sp.w, mainH, sp.d, 24, 56), mat);
      shaft.position.set(sp.x, mainH / 2, sp.z);
      this.scene.add(shaft);
      this.addSolidBox(shaft);

      const pod = new THREE.Mesh(facadeBox(sp.w + 3.2, 10, sp.d + 3.2, 20, 10), this.shopMat);
      pod.position.set(sp.x, 5, sp.z);
      pod.castShadow = true;
      pod.receiveShadow = true;
      for (const [over, y, h] of [[4.6, 4.6, 0.3], [3.9, 10.2, 0.5]]) { // canopy over the shops, and a parapet
        const ledge = new THREE.Mesh(new THREE.BoxGeometry(sp.w + over, h, sp.d + over), podiumMat);
        ledge.position.set(sp.x, y, sp.z);
        this.scene.add(ledge);
        if (y < 10) this.overhang(sp.x, y, sp.z, sp.w + over, h, sp.d + over);
      }
      this.scene.add(pod);
      this.addSolidBox(pod);

      const tube = this.neonMat(['#ff2d8e', '#16d9ff', '#ff7a2f', '#9a5bff', '#1df0b4'][i % 5]);
      for (const y of [10.55, 4.86]) for (const [w, d, ox, oz] of [[sp.w + 4.5, 0.14, 0, sp.d / 2 + 2.2], [sp.w + 4.5, 0.14, 0, -sp.d / 2 - 2.2], [0.14, sp.d + 4.5, sp.w / 2 + 2.2, 0], [0.14, sp.d + 4.5, -sp.w / 2 - 2.2, 0]]) {
        const n = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), tube);
        n.position.set(sp.x + ox, y, sp.z + oz);
        this.scene.add(n);
      }
      if (i % 2 === 0) for (const [cx, cz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const n = new THREE.Mesh(new THREE.BoxGeometry(0.46, mainH - 11, 0.46), tube);
        n.position.set(sp.x + (cx * (sp.w + 0.2)) / 2, 11 + (mainH - 11) / 2, sp.z + (cz * (sp.d + 0.2)) / 2);
        this.scene.add(n);
      }

      const upH = sp.h - mainH;
      const up = new THREE.Mesh(facadeBox(sp.w * 0.72, upH, sp.d * 0.72, 24, 56), mat);
      up.position.set(sp.x, mainH + upH / 2, sp.z);
      this.scene.add(up);
      for (const [k, y] of [[1, mainH], [0.72, sp.h]]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(sp.w * k + 0.6, 0.9, sp.d * k + 0.6), podiumMat);
        cap.position.set(sp.x, y + 0.2, sp.z);
        this.scene.add(cap);
      }

      if (sp.h >= 105) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(sp.w * 0.74, 0.45, sp.d * 0.74), new THREE.MeshBasicMaterial({ color: sp.accent }));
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


  /** Neon that is only a coloured tube by day and burns after dusk. */
  private neon: { m: THREE.MeshBasicMaterial; c: THREE.Color }[] = [];
  private neonMat(hex: string): THREE.MeshBasicMaterial {
    const old = this.neon.find((n) => n.c.getHexString() === new THREE.Color(hex).getHexString());
    if (old) return old.m;
    const m = new THREE.MeshBasicMaterial({ color: hex });
    this.neon.push({ m, c: new THREE.Color(hex) });
    return m;
  }

  /** Palms down the main streets, planted verges, and light under every downtown lamp. */
  private dressBoulevard(): void {
    const open = (x: number, z: number, r: number): boolean => !this.solids.blocked(x, z, 0.4, r, 7) ;
    const taken: [number, number][] = [];
    const palm = (x: number, z: number, s: number): void => {
      if (!open(x, z, 0.5) || taken.some(([a, b]) => Math.hypot(a - x, b - z) < 6)) return;
      taken.push([x, z]);
      this.street.addPalm(x, z, s);
    };
    const wob = (n: number): number => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
    const crossing = (x: number): boolean => Math.abs(x + 44) < 15 || Math.abs(Math.abs(x) - 240) < 15;
    this.planterPalms.forEach(([x, z], i) => { taken.push([x, z]); this.street.addPalm(x, z, 1.35 + (i % 3) * 0.12); });
    for (let i = -13; i <= 12; i++) for (const z of [-14.7, 14.7]) {
      const x = 24 + i * 32;
      if (!crossing(x)) palm(x, z, 1.2 + wob(x + z) * 0.35);
    }
    const verge: THREE.Matrix4[] = [];
    const lawn = (x: number, z: number, w: number, d: number): void => { verge.push(new THREE.Matrix4().makeScale(w, 1, d).setPosition(x, 0.05, z)); };
    const clear = (x: number, z: number, w: number, d: number): boolean => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!open(x + a * w * 0.45, z + b * d * 0.45, 0.3)) return false; return true; };
    for (let x = -424; x <= 424; x += 16) for (const z of [68.6, 91.4]) { // the south road
      if (crossing(x) || (z > 90 && x > -236 && x < -56) || !clear(x, z, 12, 2.6)) continue;
      lawn(x, z, 12, 2.6); palm(x, z, 1.05 + wob(x * z) * 0.4);
    }
    for (const ax of [-44, -240, 240]) for (const side of [-13.2, 13.2]) for (let z = -300; z <= 150; z += 16) { // the avenues
      if (Math.abs(z) < 32 || Math.abs(z - 80) < 18 || Math.abs(z + 96) < 10 || !clear(ax + side, z, 2.6, 12)) continue;
      lawn(ax + side, z, 2.6, 12); palm(ax + side, z, 1.05 + wob(ax + z) * 0.4);
    }
    const grass = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.09, 1), new THREE.MeshStandardMaterial({ color: '#4c7c38', roughness: 0.95 }), verge.length);
    verge.forEach((m, i) => grass.setMatrixAt(i, m));
    grass.receiveShadow = true; grass.userData.solid = false;
    this.scene.add(grass);
    const pools: [number, number][] = [];
    for (let i = -12; i <= 12; i++) {
      const x = 8 + i * 32;
      if (Math.abs(x + 240) >= 14 && Math.abs(x - 240) >= 14) pools.push([x, -12.1], [x, 12.1]);
    }
    this.street.addPools(pools);
  }

  private waterTex: THREE.CanvasTexture | null = null;

  // District with character: a big city park (lawn, paths, pond, instanced forest) and a river waterfront (boardwalk, piers, boats).
  private buildParkAndWaterfront(): void {
    let seed = 777;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();

    // ---------- PARK (x -226..-62, z 90..160) ----------
    const px0 = -226, px1 = -62, pz0 = 90, pz1 = 160;
    const pcx = (px0 + px1) / 2, pcz = (pz0 + pz1) / 2;
    const lawn = new THREE.Mesh(
      new THREE.PlaneGeometry(px1 - px0, pz1 - pz0),
      new THREE.MeshStandardMaterial({ color: '#4c8a3e', roughness: 0.95 })
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(pcx, 0.03, pcz);
    lawn.receiveShadow = true;
    this.scene.add(lawn);

    const pathMat = new THREE.MeshStandardMaterial({ color: '#d9cdb8', roughness: 0.8 });
    const addPath = (cx: number, cz: number, w: number, d: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), pathMat);
      m.position.set(cx, 0.08, cz);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    addPath(pcx, pcz, px1 - px0, 5);
    addPath(pcx, pcz, 5, pz1 - pz0);
    addPath(pcx - 42, pcz, 4, pz1 - pz0);
    addPath(pcx + 42, pcz, 4, pz1 - pz0);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(17, 17.6, 0.7, 36), new THREE.MeshStandardMaterial({ color: '#b8bfc9', roughness: 0.5 }));
    rim.position.set(pcx, 0.35, pcz);
    rim.userData.solid = false;
    for (let i = 0; i < 36; i++) { // a low wall all the way round, and water you wade in rather than walk on
      const a = (i / 36) * Math.PI * 2;
      this.solids.box(pcx + Math.cos(a) * 16.4, pcz + Math.sin(a) * 16.4, 1.5, 3.1, 0, 0.7, -a);
    }
    this.scene.add(rim);
    const pond = new THREE.Mesh(
      new THREE.CylinderGeometry(15.6, 15.6, 0.3, 36),
      createWaterMaterial('#1c8ea0', this.waterNormal, 6)
    );
    pond.position.set(pcx, 0.62, pcz);
    pond.userData.solid = false;
    this.scene.add(pond);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(34, 0.5, 4), new THREE.MeshStandardMaterial({ color: '#8b6a45', roughness: 0.7 }));
    bridge.position.set(pcx, 0.95, pcz);
    this.scene.add(bridge);
    for (const s of [1, -1]) for (let i = 0; i < 2; i++) { // steps up onto it from the path
      const st = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8 - i * 0.36, 4), bridge.material);
      st.position.set(pcx + s * (17.5 + i * 1.05), (0.8 - i * 0.36) / 2, pcz);
      this.scene.add(st);
    }
    const bridgeRail = new THREE.MeshStandardMaterial({ color: '#6f5236', roughness: 0.75 });
    for (const s of [1, -1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(34, 0.1, 0.1), bridgeRail);
      r.position.set(pcx, 2.1, pcz + s * 1.9);
      this.scene.add(r);
      for (let i = 0; i <= 12; i++) { const q0 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.1), bridgeRail); q0.position.set(pcx - 17 + i * (34 / 12), 1.62, pcz + s * 1.9); this.scene.add(q0); }
    }

    const TREES = 130;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.6, 3.2, 6), new THREE.MeshStandardMaterial({ color: '#5a3b24', roughness: 0.9 }), TREES);
    const crowns = new THREE.InstancedMesh(this.foliageGeo(3.1, 2.2, 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, vertexColors: true }), TREES);
    crowns.castShadow = true;
    const parkLeaves = new LeafCards();
    parkLeaves.clump(new THREE.Vector3(), 3.15, 112, 2.0, new THREE.Color('#ffffff'), new THREE.Vector3(0, -1.2, 0), seeded(61));
    const leafy = new THREE.InstancedMesh(parkLeaves.geometry(), leafMaterial(), TREES);
    leafy.receiveShadow = true;
    const palette = ['#2f6b34', '#3c8040', '#4d9448', '#6aa34a', '#5c9a3e', '#83b04c'];
    let placed = 0;
    let guard = 0;
    while (placed < TREES && guard++ < 3000) {
      const x = px0 + 6 + rnd() * (px1 - px0 - 12);
      const z = pz0 + 6 + rnd() * (pz1 - pz0 - 12);
      if (Math.hypot(x - pcx, z - pcz) < 21) continue;
      if (Math.abs(z - pcz) < 5 || Math.abs(x - pcx) < 5 || Math.abs(x - (pcx - 42)) < 4.5 || Math.abs(x - (pcx + 42)) < 4.5) continue;
      const sc = 0.8 + rnd() * 0.9;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6);
      m4.compose(new THREE.Vector3(x, 1.6 * sc, z), q, new THREE.Vector3(sc, sc, sc));
      trunks.setMatrixAt(placed, m4);
      m4.compose(new THREE.Vector3(x, 4.6 * sc, z), q, new THREE.Vector3(sc * (0.9 + rnd() * 0.4), sc * (0.9 + rnd() * 0.5), sc));
      leafy.setMatrixAt(placed, m4);
      crowns.setMatrixAt(placed, m4.scale(new THREE.Vector3(0.74, 0.74, 0.74)));
      const tint = new THREE.Color(palette[Math.floor(rnd() * palette.length)]);
      leafy.setColorAt(placed, tint.clone().multiplyScalar(1.35));
      crowns.setColorAt(placed, tint.multiplyScalar(0.5));
      placed++;
    }
    trunks.count = placed;
    crowns.count = placed;
    leafy.count = placed;
    this.scene.add(trunks);
    this.scene.add(leafy);
    this.scene.add(crowns);

    const woodMat = new THREE.MeshStandardMaterial({ color: '#9c643a', roughness: 0.7 });
    const lampMat = new THREE.MeshBasicMaterial({ color: '#ffd9a0' });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#1e2430', metalness: 0.6, roughness: 0.4 });
    for (let i = 0; i < 14; i++) {
      const lx = px0 + 12 + i * ((px1 - px0 - 24) / 13);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 4.6, 6), poleMat);
      pole.position.set(lx, 2.3, pcz + 3.6);
      this.scene.add(pole);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), lampMat);
      bulb.position.set(lx, 4.7, pcz + 3.6);
      this.scene.add(bulb);
      if (i % 2 === 0) {
        const bx = lx + 4, bz = pcz - 3.4;
        const seat = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 0.7), woodMat);
        seat.position.set(bx, 0.56, bz);
        const back = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.45, 0.08), woodMat);
        back.position.set(bx, 0.88, bz - 0.32);
        this.scene.add(seat, back);
        for (const ox of [-1.15, 1.15]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.54, 0.65), poleMat);
          leg.position.set(bx + ox, 0.29, bz);
          this.scene.add(leg);
        }
        this.colliders.push(new THREE.Box3(new THREE.Vector3(bx - 1.45, 0, bz - 0.42), new THREE.Vector3(bx + 1.45, 1.15, bz + 0.42)));
      }
    }

    // ---------- WATERFRONT (boardwalk z 160..176, river z 176..316) ----------
    const wood = new THREE.MeshStandardMaterial({ color: '#8a6a48', roughness: 0.75 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(800, 0.5, 16), wood);
    board.position.set(0, 0.25, 168);
    board.receiveShadow = true;
    this.scene.add(board);
    const railMat = new THREE.MeshStandardMaterial({ color: '#cfd6e0', metalness: 0.6, roughness: 0.35 });
    // The railing stops wherever you can walk out over the water: piers, the marina and the port
    const gaps = [[-304.2, -295.8], [-144.2, -135.8], [35.8, 44.2], [68.3, 71.7], [95, 245], [285.8, 294.2], [298, 393]];
    let from = -400;
    const postAt: number[] = [];
    for (const [a, b] of [...gaps, [400, 400]]) {
      const len = a - from;
      for (const y of [0.98, 1.5]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.1), railMat);
        rail.position.set(from + len / 2, y, 175.6);
        this.scene.add(rail);
      }
      const n = Math.max(1, Math.round(len / 4));
      for (let i = 0; i <= n; i++) postAt.push(from + (len * i) / n);
      from = b;
    }
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.08, 1.05, 6), railMat, postAt.length);
    postAt.forEach((x, i) => posts.setMatrixAt(i, m4.makeTranslation(x, 1.02, 175.6)));
    this.scene.add(posts);
    for (const pxx of [-300, -140, 40, 290]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, 32), wood);
      pier.position.set(pxx, 0.25, 190);
      this.scene.add(pier);
    }

    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 700; i++) {
      const y = rnd() * 256;
      const x = rnd() * 256;
      const l = 6 + rnd() * 24;
      const v = rnd() > 0.5 ? 255 : 30;
      g.strokeStyle = `rgba(${v},${v},${v},0.14)`;
      g.lineWidth = 1 + rnd() * 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + l, y + (rnd() - 0.5) * 3);
      g.stroke();
    }
    this.waterTex = new THREE.CanvasTexture(cv);
    this.waterTex.wrapS = this.waterTex.wrapT = THREE.RepeatWrapping;
    this.waterTex.repeat.set(50, 8);
    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(8000, 140),
      createWaterMaterial('#0a5f86', this.waterNormal, 22, 176)
    );
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, 0.04, 246);
    river.userData.solid = false;
    this.scene.add(river);
  }

  // Outer districts with their own character: Stadium (north-east), Industrial yard (north-west), Beach (south-east).
  private buildOuterDistricts(): void {
    let seed = 4242;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const UP = new THREE.Vector3(0, 1, 0);
    const glowMat = new THREE.MeshBasicMaterial({ color: '#fff3c4' });
    const steel = new THREE.MeshStandardMaterial({ color: '#8a93a3', metalness: 0.6, roughness: 0.4 });

    // ================= STADIUM (center 323, -218) =================
    const sx = 323, sz = -218;
    const sFloor = new THREE.Mesh(new THREE.PlaneGeometry(140, 70), new THREE.MeshStandardMaterial({ color: '#555b68', roughness: 0.9 }));
    sFloor.rotation.x = -Math.PI / 2;
    sFloor.position.set(sx, 0.05, sz);
    this.scene.add(sFloor);

    const ellipseRing = (outerR: number, innerR: number, h: number, color: string): THREE.Mesh => {
      const k = 0.484;
      const shape = new THREE.Shape();
      shape.absellipse(0, 0, outerR, outerR * k, 0, Math.PI * 2, false, 0);
      const hole = new THREE.Path();
      hole.absellipse(0, 0, innerR, innerR * k, 0, Math.PI * 2, true, 0);
      shape.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 40 });
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1 }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(sx, 0.05, sz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    for (const [o, i, h, c] of [[42, 32, 5, '#b83a3a'], [52, 42, 9, '#d4b13a'], [62, 52, 14, '#2f5fb0']] as [number, number, number, string][]) {
      const ring = ellipseRing(o, i, h, c);
      this.scene.add(ring);
    }
    // Outer facade wall
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(62.6, 62.6, 17, 56, 1, true),
      new THREE.MeshStandardMaterial({ color: '#cdd3dd', roughness: 0.5, side: THREE.DoubleSide })
    );
    wall.scale.z = 0.484;
    wall.position.set(sx, 8.5, sz);
    this.scene.add(wall);
    const ledRing = new THREE.Mesh(new THREE.TorusGeometry(62.7, 0.35, 6, 80), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
    ledRing.rotation.x = Math.PI / 2;
    ledRing.scale.y = 0.484;
    ledRing.position.set(sx, 17.2, sz);
    this.scene.add(ledRing);
    // Pitch
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(58, 28), new THREE.MeshStandardMaterial({ color: '#3f9a45', roughness: 0.9 }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(sx, 0.12, sz);
    pitch.receiveShadow = true;
    this.scene.add(pitch);
    const lineMat = new THREE.MeshBasicMaterial({ color: '#f4f7f2' });
    const addLine = (w: number, d: number, x: number, z: number) => {
      const l = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), lineMat);
      l.position.set(sx + x, 0.14, sz + z);
      this.scene.add(l);
    };
    addLine(0.4, 28, 0, 0);
    addLine(58, 0.4, 0, 14);
    addLine(58, 0.4, 0, -14);
    addLine(0.4, 28, 29, 0);
    addLine(0.4, 28, -29, 0);
    addLine(9, 0.3, 24.5, 6.5);
    addLine(9, 0.3, 24.5, -6.5);
    addLine(9, 0.3, -24.5, 6.5);
    addLine(9, 0.3, -24.5, -6.5);
    const circle = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.2, 4, 28), lineMat);
    circle.rotation.x = Math.PI / 2;
    circle.position.set(sx, 0.14, sz);
    this.scene.add(circle);
    // Floodlight towers
    for (const [fx, fz] of [[-60, -32], [60, -32], [-60, 32], [60, 32]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 38, 8), steel);
      pole.position.set(sx + fx, 19, sz + fz);
      this.scene.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 1.2), glowMat);
      head.position.set(sx + fx, 39, sz + fz);
      head.lookAt(sx, 20, sz);
      this.scene.add(head);
    }
    const sLight = new THREE.PointLight('#fff1c0', 40, 90);
    sLight.position.set(sx, 30, sz);
    this.scene.add(sLight);
    this.nightLights.push(sLight);
    // Sign
    const sSign = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 8),
      new THREE.MeshBasicMaterial({ map: createSignTexture('AVERON ARENA', 'LIVE EVENTS TONIGHT', '#0b162c', '#ffffff', '#38bdf8') })
    );
    sSign.position.set(sx, 24, sz + 32);
    this.scene.add(sSign);
    // A case behind it, on two legs that stand against the outside wall
    const sBox = new THREE.Mesh(new THREE.BoxGeometry(36.4, 8.4, 0.7), new THREE.MeshStandardMaterial({ color: '#141c2c', roughness: 0.5, metalness: 0.4 }));
    sBox.position.set(sx, 24, sz + 31.6); sBox.castShadow = true;
    this.scene.add(sBox);
    for (const x of [-13, 13]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 20.4, 8), steel);
      leg.position.set(sx + x, 10.2, sz + 31.6); leg.castShadow = true;
      this.scene.add(leg);
    }

    // ================= INDUSTRIAL YARD (center -323, -218) =================
    const ix = -323, iz = -218;
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(140, 70), new THREE.MeshStandardMaterial({ color: '#4b4f57', roughness: 0.95 }));
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(ix, 0.05, iz);
    yard.receiveShadow = true;
    this.scene.add(yard);
    const metal = new THREE.MeshStandardMaterial({ color: '#7d8795', metalness: 0.55, roughness: 0.55 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#3c424d', metalness: 0.5, roughness: 0.5 });
    const warmWin = new THREE.MeshBasicMaterial({ color: '#ffcf80' });
    for (let i = 0; i < 4; i++) {
      const wx = ix - 48 + i * 26;
      const w = 22 + rnd() * 4, d = 18 + rnd() * 6, h = 9 + rnd() * 3;
      const wh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), metal);
      wh.position.set(wx, h / 2, iz - 18);
      wh.castShadow = true;
      this.scene.add(wh);
      this.addSolidBox(wh);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 0.6, d + 1), darkMetal);
      roof.position.set(wx, h + 0.3, iz - 18);
      this.scene.add(roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, h * 0.55, 0.3), warmWin);
      door.position.set(wx, h * 0.3, iz - 18 + d / 2 + 0.1);
      this.scene.add(door);
    }
    // Silos
    for (let i = 0; i < 6; i++) {
      const sh = 20 + (i % 3) * 4;
      const silo = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, sh, 14), new THREE.MeshStandardMaterial({ color: '#c6ccd6', metalness: 0.4, roughness: 0.4 }));
      silo.position.set(ix + 8 + i * 9.5, sh / 2, iz + 8);
      silo.castShadow = true;
      this.scene.add(silo);
      this.addSolidBox(silo);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), darkMetal);
      cap.position.set(ix + 8 + i * 9.5, sh, iz + 8);
      this.scene.add(cap);
    }
    // Smokestacks with red/white bands and blinking beacons
    for (let i = 0; i < 3; i++) {
      const stx = ix - 56 + i * 7, stz = iz + 22;
      for (let b = 0; b < 4; b++) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(2.1 - b * 0.1, 2.3 - b * 0.1, 11, 10), new THREE.MeshStandardMaterial({ color: b % 2 ? '#e5e7eb' : '#d1423a', roughness: 0.6 }));
        band.position.set(stx, 5.5 + b * 11, stz);
        this.scene.add(band);
      }
      this.addSolidBox(new THREE.Mesh(new THREE.BoxGeometry(4.6, 44, 4.6)).translateX(stx).translateY(22).translateZ(stz));
      const bc = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 8), new THREE.MeshBasicMaterial({ color: '#ff3b30' }));
      bc.position.set(stx, 45, stz);
      this.scene.add(bc);
      this.blinkers.push(bc);
    }
    // Container stacks (instanced)
    const conts = new THREE.InstancedMesh(new THREE.BoxGeometry(6, 2.6, 2.4), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0.3 }), 96);
    const cPal = ['#c0392b', '#2471a3', '#d68910', '#27ae60', '#7d3c98', '#cfd8dc'];
    let ci = 0;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        const stack = 1 + Math.floor(rnd() * 3);
        for (let lv = 0; lv < stack && ci < 96; lv++) {
          q.setFromAxisAngle(UP, 0);
          m4.compose(new THREE.Vector3(ix + 14 + col * 7, 1.3 + lv * 2.6, iz - 4 + row * 3.4), q, new THREE.Vector3(1, 1, 1));
          conts.setMatrixAt(ci, m4);
          conts.setColorAt(ci, new THREE.Color(cPal[Math.floor(rnd() * cPal.length)]));
          ci++;
        }
      }
    }
    conts.count = ci;
    conts.castShadow = true;
    this.scene.add(conts);
    // Gantry crane
    for (const lx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 26, 1.2), new THREE.MeshStandardMaterial({ color: '#e0a82e', roughness: 0.5, metalness: 0.4 }));
      leg.position.set(ix + 38 + lx * 16, 13, iz + 2);
      this.scene.add(leg);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(36, 1.8, 1.8), new THREE.MeshStandardMaterial({ color: '#e0a82e', roughness: 0.5, metalness: 0.4 }));
    beam.position.set(ix + 38, 26.5, iz + 2);
    this.scene.add(beam);
    // Yard floodlights
    for (const [lx, lz] of [[-60, -30], [60, -30], [-60, 30], [60, 30]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 12, 6), darkMetal);
      p.position.set(ix + lx, 6, iz + lz);
      this.scene.add(p);
      const hd = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 1.2), glowMat);
      hd.position.set(ix + lx, 12.2, iz + lz);
      this.scene.add(hd);
    }
    const iLight = new THREE.PointLight('#ffd9a0', 30, 80);
    iLight.position.set(ix, 14, iz);
    this.scene.add(iLight);
    this.nightLights.push(iLight);

    // ================= BEACH (center 323, 125) =================
    const bx = 323, bz = 125;
    const sandMat = new THREE.MeshStandardMaterial({ color: '#dcc596', roughness: 1 });
    addSand(sandMat, 187);
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(140, 70), sandMat);
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(bx, 0.04, bz);
    sand.receiveShadow = true;
    this.scene.add(sand);
    // The sand runs over the promenade and slides down into the sea, so you can walk straight into the water
    const S0 = 298, S1 = 393;
    const shoreY = (z: number): number => z < 159.4 ? 0.05 + 0.52 * THREE.MathUtils.smoothstep(z, 151.5, 159.4) : z < 177 ? 0.57 : 0.57 - 0.74 * ((z - 177) / 15.5);
    const slope = new THREE.PlaneGeometry(S1 - S0, 41, 12, 40).rotateX(-Math.PI / 2);
    slope.translate((S0 + S1) / 2, 0, 172);
    const sp3 = slope.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < sp3.count; i++) sp3.setY(i, shoreY(sp3.getZ(i)));
    slope.computeVertexNormals();
    const shore = new THREE.Mesh(slope, sandMat);
    shore.receiveShadow = true; shore.userData.solid = false;
    this.scene.add(shore);
    for (let z = 152; z < 188; z += 0.5) this.solids.box((S0 + S1) / 2, z + 0.25, S1 - S0, 0.5, -0.4, Math.max(0.02, shoreY(z + 0.25)));
    // Umbrellas + towels (instanced)
    const UMB = 30;
    const umbTop = new THREE.InstancedMesh(new THREE.ConeGeometry(2.3, 0.9, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 }), UMB);
    const umbPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 3, 5), steel, UMB);
    const towels = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.05, 2.6), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), UMB);
    towels.userData.lift = true; towels.userData.thing = 'beach towel';
    const uPal = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#ffffff'];
    for (let i = 0; i < UMB; i++) {
      const ux = bx - 60 + rnd() * 120, uz = bz - 20 + rnd() * 40;
      q.identity();
      m4.compose(new THREE.Vector3(ux, 3.2, uz), q, new THREE.Vector3(1, 1, 1));
      umbTop.setMatrixAt(i, m4);
      umbTop.setColorAt(i, new THREE.Color(uPal[Math.floor(rnd() * uPal.length)]));
      m4.compose(new THREE.Vector3(ux, 1.5, uz), q, new THREE.Vector3(1, 1, 1));
      umbPole.setMatrixAt(i, m4);
      q.setFromAxisAngle(UP, rnd() * 3);
      m4.compose(new THREE.Vector3(ux + 1.4, 0.08, uz + 1.2), q, new THREE.Vector3(1, 1, 1));
      towels.setMatrixAt(i, m4);
      towels.setColorAt(i, new THREE.Color(uPal[Math.floor(rnd() * uPal.length)]));
    }
    this.scene.add(umbTop);
    this.scene.add(umbPole);
    this.scene.add(towels);
    // Palm trees
    const PALMS = 26;
    const palm = buildPalm();
    const pTrunk = new THREE.InstancedMesh(palm.trunk, new THREE.MeshStandardMaterial({ color: '#8b6a45', roughness: 0.9 }), PALMS);
    const pLeaf = new THREE.InstancedMesh(palm.crown, new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.62, color: '#dfeed2' }), PALMS);
    for (let i = 0; i < PALMS; i++) {
      const px = bx - 66 + rnd() * 132;
      const pz = bz - 30 + rnd() * 18;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rnd() - 0.5) * 25);
      m4.compose(new THREE.Vector3(px, 0, pz), q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.85 + (i % 5) * 0.08));
      pTrunk.setMatrixAt(i, m4);
      pLeaf.setMatrixAt(i, m4);
    }
    pTrunk.castShadow = true;
    pLeaf.castShadow = true;
    this.scene.add(pTrunk);
    this.scene.add(pLeaf);
    // Lifeguard tower and volleyball court
    // Art-deco lifeguard huts on stilts, each in its own colours
    ([[20, 30, '#36c9c0', '#ff7fa3'], [-14, 27, '#ffcf5c', '#ff6b5e'], [56, 28, '#ff8fb4', '#36c9c0']] as [number, number, string, string][]).forEach(([ox, oz, wall, trim]) => {
      const lg = new THREE.Group();
      const paint = (c: string): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 });
      const wallM = paint(wall), trimM = paint(trim), white = paint('#fff8ec');
      const part = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material): void => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true;
        lg.add(b);
      };
      for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) part(0.22, 2, 0.22, x, 1, z, white);
      part(4.8, 0.16, 5, 0, 2.05, 0.3, white);
      part(3.2, 2.3, 2.9, 0, 3.25, -0.6, wallM);
      for (const y of [2.5, 3, 3.5, 4]) part(3.26, 0.09, 2.96, 0, y, -0.6, white);
      part(2, 0.9, 0.06, 0, 3.55, 0.87, new THREE.MeshStandardMaterial({ color: '#183640', roughness: 0.12, metalness: 0.6 }));
      part(4.4, 0.2, 4.6, 0, 4.5, 0.1, trimM);
      part(2.8, 0.2, 3, 0, 4.72, -0.1, white);
      part(0.18, 1.7, 1.5, 0, 5.5, -0.1, trimM);
      for (const y of [2.55, 2.95]) { part(4.8, 0.07, 0.07, 0, y, 2.75, trimM); for (const x of [-2.36, 2.36]) part(0.07, 0.07, 1.9, x, y, 1.8, trimM); }
      for (const [x, z] of [[-2.36, 2.75], [0, 2.75], [2.36, 2.75], [-2.36, 0.88], [2.36, 0.88]]) part(0.08, 0.92, 0.08, x, 2.55, z, trimM);
      for (let k = 0; k < 7; k++) part(1.1, 0.08, 0.3, 2.94, 0.25 + k * 0.28, 2.4 - k * 0.42, white);
      for (const x of [2.44, 3.44]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 3.25), white); b.position.set(x, 1.04, 1.19); b.rotation.x = Math.atan2(0.28, 0.42); b.castShadow = true; lg.add(b); } // the two sides of the steps
      lg.position.set(bx + ox, 0.05, bz + oz);
      this.scene.add(lg);
    });
    // Rows of sunbeds
    const bedG = mergeGeometries([
      new THREE.BoxGeometry(0.72, 0.1, 1.35).translate(0, 0.36, 0.25),
      new THREE.BoxGeometry(0.72, 0.1, 0.8).rotateX(0.75).translate(0, 0.62, -0.7),
      new THREE.BoxGeometry(0.06, 0.34, 0.06).translate(-0.3, 0.17, 0.8), new THREE.BoxGeometry(0.06, 0.34, 0.06).translate(0.3, 0.17, 0.8),
      new THREE.BoxGeometry(0.06, 0.34, 0.06).translate(-0.3, 0.17, -0.4), new THREE.BoxGeometry(0.06, 0.34, 0.06).translate(0.3, 0.17, -0.4),
    ])!;
    const beds = new THREE.InstancedMesh(bedG, new THREE.MeshStandardMaterial({ roughness: 0.75 }), 48);
    beds.userData.lift = true; beds.userData.thing = 'sun lounger';
    for (let i = 0; i < 48; i++) {
      m4.makeRotationY(Math.PI + (rnd() - 0.5) * 0.12).setPosition(bx - 18 + (i % 16) * 4.6 + Math.floor((i % 16) / 2) * -1.6, 0.06, bz + 14 + Math.floor(i / 16) * 5);
      beds.setMatrixAt(i, m4);
      beds.setColorAt(i, new THREE.Color(['#fff8ec', '#8fe0da', '#ffb7c6', '#fff8ec'][Math.floor(rnd() * 4)]));
    }
    beds.castShadow = true; beds.receiveShadow = true;
    this.scene.add(beds);
    for (const vx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.4, 6), steel);
      post.position.set(bx - 30 + vx * 5, 1.7, bz + 4);
      this.scene.add(post);
    }
    const net = new THREE.Mesh(new THREE.BoxGeometry(10, 1, 0.06), new THREE.MeshBasicMaterial({ color: '#f1f5f9', transparent: true, opacity: 0.7 }));
    net.position.set(bx - 30, 2.8, bz + 4);
    this.scene.add(net);
    const court = new THREE.Mesh(new THREE.PlaneGeometry(16, 9), new THREE.MeshStandardMaterial({ color: '#f1e2b2', roughness: 1 }));
    court.rotation.x = -Math.PI / 2;
    court.position.set(bx - 30, 0.06, bz + 4);
    this.scene.add(court);
  }

  // ---------- Venue strip: pub, restaurant, burger bar, mart, clinic, hotel (interactive Press-E) ----------
  private venueInfo = new Map<string, { kind: string; name: string; accent: string; cx: number; outPos?: THREE.Vector3; level?: number; tier?: string }>();
  private staff: { group: THREE.Group; arm: THREE.Object3D; phase: number }[] = [];
  private venueZones: { venueId: string; label: string; pos: THREE.Vector3; radius: number }[] = [];
  private signalLamps: { r: THREE.MeshBasicMaterial; a: THREE.MeshBasicMaterial; g: THREE.MeshBasicMaterial }[] = [];

  private buildVenueStrip(): void {
    const subtitles: Record<string, string> = {
      pub: 'PINTS · COCKTAILS · LIVE MUSIC',
      restaurant: 'ITALIAN KITCHEN · WINE',
      fastfood: 'FLAME GRILLED · HOT · FAST',
      store: 'FRESH COFFEE · SNACKS · OPEN 24/7',
      clinic: 'HEALTH & WELLBEING',
      hotel: 'LUXURY SUITES · CONCIERGE',
      police: 'PROTECT & SERVE · PRECINCT 1',
    };
    const signNames: Record<string, string> = {
      gilded_lion: 'THE GILDED LION',
      bella_cucina: 'BELLA CUCINA',
      burger_barn: 'BURGER BARN',
      mart247: '24/7 MART',
      city_clinic: 'CITY CLINIC',
      grand_hotel: 'GRAND HOTEL',
      police_station: 'AVERON POLICE',
    };
    const styleByKind: Record<string, { wall: string; plinth: string; trim: string; glow: string; door: string; facade: 'glass' | 'stucco' | 'deco' | 'concrete' }> = {
      pub: { wall: '#6e3b30', plinth: '#2b1c17', trim: '#c79b44', glow: '#ffae52', door: '#361c12', facade: 'stucco' },
      restaurant: { wall: '#a86548', plinth: '#3c2a21', trim: '#e6d8c3', glow: '#ffd18c', door: '#452418', facade: 'stucco' },
      fastfood: { wall: '#c94932', plinth: '#3b2420', trim: '#facc15', glow: '#ffe48c', door: '#7c1d18', facade: 'deco' },
      store: { wall: '#e8ece6', plinth: '#1e293b', trim: '#16a34a', glow: '#e0fff2', door: '#14532d', facade: 'concrete' },
      clinic: { wall: '#dce7ef', plinth: '#475569', trim: '#38bdf8', glow: '#d8f3ff', door: '#1e3a5f', facade: 'glass' },
      hotel: { wall: '#312942', plinth: '#1c1826', trim: '#d4af37', glow: '#ffdf9e', door: '#2a1d3a', facade: 'deco' },
      police: { wall: '#4e5d73', plinth: '#1e293b', trim: '#2563eb', glow: '#bfe0ff', door: '#172554', facade: 'concrete' },
    };
    const STATION = { id: 'police_station', name: 'AVERON Police', kind: 'police', tagline: 'Serve & protect', accent: '#2563eb', items: [] as never[] };
    const strip: { id: string; name: string; kind: string; accent: string }[] = [...VENUES, STATION];
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d6b25a', metalness: 0.85, roughness: 0.25 });
    const potMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.65 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2b7a3d', roughness: 0.85 });

    strip.forEach((v, i) => {
      const cx = -25 + i * 10;
      const st = styleByKind[v.kind] ?? styleByKind.store;
      this.venueInfo.set(v.id, { kind: v.kind === 'police' ? 'jail' : v.kind, name: v.name, accent: v.accent, cx });
      const w = 9.0, d = 16, h = 12.5 + (i % 3) * 3;
      const cz = 30 + d / 2;

      const { map, emissiveMap, ormMap } = createSkyscraperFacadeTextures(95 + i * 13, st.wall, 5, Math.max(4, Math.round(h / 2.6)), st.facade);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
      const bodyMat = new THREE.MeshStandardMaterial({
        map,
        emissiveMap,
        roughnessMap: ormMap,
        metalnessMap: ormMap,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.72,
        roughness: 1,
        metalness: 1,
      });
      this.windowMaterials.push(bodyMat);

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
      body.position.set(cx, h / 2, cz);
      body.castShadow = true;
      body.receiveShadow = true;
      this.scene.add(body);
      this.addSolidBox(body);

      // Architectural ground-floor plinth, pilasters & cornice ledge
      const plinthMat = new THREE.MeshStandardMaterial({ color: st.plinth, roughness: 0.55, metalness: 0.15 });
      const trimMat = new THREE.MeshStandardMaterial({ color: st.trim, roughness: 0.4, metalness: 0.35 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.55, 0.65), plinthMat);
      plinth.position.set(cx, 0.55, 29.8);
      this.scene.add(plinth);
      for (const sx of [-w / 2 + 0.22, w / 2 - 0.22]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.46, 5.2, 0.55), plinthMat);
        pil.position.set(cx + sx, 2.8, 29.82);
        this.scene.add(pil);
      }
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.36, 0.9), trimMat);
      cornice.position.set(cx, 5.45, 29.65);
      this.scene.add(cornice);
      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4), plinthMat);
      roofCap.position.set(cx, h + 0.25, cz);
      this.scene.add(roofCap);

      // Warm glowing display windows with visible interior showcase shelving for retail / clinic / pub
      const winGlass = new THREE.MeshStandardMaterial({
        color: v.kind === 'store' ? '#c8f5e1' : '#4a6070',
        emissive: st.glow,
        emissiveIntensity: v.kind === 'store' ? 1.15 : 0.9,
        roughness: 0.1,
        metalness: 0.32,
      });
      this.windowMaterials.push(winGlass);
      const front = new THREE.Mesh(new THREE.BoxGeometry(w - 0.9, 4.4, 0.28), winGlass);
      front.position.set(cx, 2.75, 29.86);
      this.scene.add(front);

      if (v.kind === 'store') {
        // Colorful illuminated retail window display goods + OPEN 24/7 neon window sign
        const itemCols = ['#ef4444', '#facc15', '#38bdf8', '#22c55e', '#f97316', '#a855f7'];
        for (const side of [-2.55, 2.55]) {
          for (const sy of [1.25, 2.05, 2.85]) {
            const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.26), plinthMat);
            shelf.position.set(cx + side, sy, 29.68);
            this.scene.add(shelf);
            for (let k = 0; k < 4; k++) {
              const prod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.18), new THREE.MeshStandardMaterial({ color: itemCols[(k + Math.round(sy * 3)) % itemCols.length], roughness: 0.4 }));
              prod.position.set(cx + side - 0.72 + k * 0.48, sy + 0.25, 29.64);
              this.scene.add(prod);
            }
          }
        }
        const openSign = new THREE.Mesh(
          new THREE.PlaneGeometry(1.5, 0.55),
          new THREE.MeshBasicMaterial({ map: createSignTexture('OPEN 24/7', 'FRESH · FAST', '#052e16', '#4ade80', '#22c55e'), toneMapped: false })
        );
        openSign.rotation.y = Math.PI;
        openSign.position.set(cx - 2.55, 3.85, 29.55);
        this.scene.add(openSign);
      }

      // Recessed entrance door with glass inset, push-bar handle & warm doorway sconces
      const doorMat = new THREE.MeshStandardMaterial({ color: st.door, roughness: 0.42, metalness: 0.2 });
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.35, 0.18), doorMat);
      door.position.set(cx, 1.98, 29.7);
      this.scene.add(door);
      const doorPane = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.9, 0.08), new THREE.MeshBasicMaterial({ color: st.glow }));
      doorPane.position.set(cx, 2.45, 29.59);
      this.scene.add(doorPane);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.12), brassMat);
      handle.position.set(cx + 0.68, 1.9, 29.56);
      this.scene.add(handle);
      for (const sx of [-1.25, 1.25]) {
        const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: v.kind === 'police' ? '#60a5fa' : '#ffe2a8' }));
        sconce.position.set(cx + sx, 3.35, 29.56);
        this.scene.add(sconce);
      }

      // Window mullions & horizontal transom
      for (const mx of [-2.85, -1.35, 1.35, 2.85]) {
        const mul = new THREE.Mesh(new THREE.BoxGeometry(0.11, 4.4, 0.14), plinthMat);
        mul.position.set(cx + mx, 2.75, 29.7);
        this.scene.add(mul);
      }
      const transom = new THREE.Mesh(new THREE.BoxGeometry(w - 0.9, 0.12, 0.14), plinthMat);
      transom.position.set(cx, 3.85, 29.7);
      this.scene.add(transom);

      // Sloped fabric / architectural canopy + illuminated shop signboard + neon roof strip
      const awn = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.26, 2.35), new THREE.MeshStandardMaterial({ color: v.accent, roughness: 0.55 }));
      awn.position.set(cx, 5.15, 28.75);
      awn.rotation.x = -0.18;
      this.scene.add(awn);
      this.overhang(cx, 5.1, 28.75, w - 0.1, 0.7, 2.4);
      const awnLip = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.24, 0.08), trimMat);
      awnLip.position.set(cx, 4.82, 27.62);
      this.scene.add(awnLip);

      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(w - 0.5, 2.55),
        new THREE.MeshBasicMaterial({ map: createSignTexture(signNames[v.id] ?? v.name.toUpperCase(), subtitles[v.kind], '#0c1424', '#ffffff', v.accent), toneMapped: false })
      );
      sign.rotation.y = Math.PI;
      sign.position.set(cx, 7.25, 29.68);
      this.scene.add(sign);
      const neonStrip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, 0.22), new THREE.MeshBasicMaterial({ color: v.accent }));
      neonStrip.position.set(cx, 8.85, 29.78);
      this.scene.add(neonStrip);

      // Flanking planter box on the left side of each storefront (solid!)
      const pot = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.65, 0.76), potMat);
      pot.position.set(cx - 3.6, 0.64, 28.9);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), leafMat);
      bush.position.set(cx - 3.6, 1.25, 28.9);
      this.scene.add(pot, bush);
      this.solids.box(cx - 3.6, 28.9, 0.8, 0.8, 0.3, 1.5);

      // Staff member out front (animated + solid cylinder collider so players never walk through them!)
      const staff = this.createPedestrian(20 + i);
      staff.group.position.set(cx + 2.9, 0.32, 27.2);
      staff.group.rotation.y = Math.PI;
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.02), new THREE.MeshStandardMaterial({ color: v.accent, roughness: 0.6 }));
      apron.position.set(0, 0.98, 0.135);
      staff.group.add(apron);
      this.scene.add(staff.group);
      this.staff.push({ group: staff.group, arm: staff.rightArm, phase: i * 1.7 });
      this.solids.cyl(cx + 2.9, 27.2, 0.36, 0.3, 2.1);

      if (v.kind === 'pub' || v.kind === 'restaurant' || v.kind === 'fastfood') {
        const wood = new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 0.7 });
        for (const tx of [cx - 2.4, cx + 0.2]) {
          const top = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.06, 14), wood);
          top.position.set(tx, 0.98, 23.6);
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.66, 8), wood);
          leg.position.set(tx, 0.64, 23.6);
          this.scene.add(top, leg);
          for (const cxo of [-0.95, 0.95]) {
            const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), wood);
            seat.position.set(tx + cxo, 0.62, 23.6);
            const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.05), wood);
            back.position.set(tx + cxo * 1.12, 0.9, 23.6);
            back.rotation.y = Math.PI / 2;
            this.scene.add(seat, back);
            for (const lx of [-0.19, 0.19]) for (const lz of [-0.19, 0.19]) {
              const cl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.05), wood);
              cl.position.set(tx + cxo + lx, 0.46, 23.6 + lz);
              this.scene.add(cl);
            }
          }
          const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.16, 8), new THREE.MeshStandardMaterial({ color: v.accent, roughness: 0.3 }));
          cup.position.set(tx + 0.2, 1.09, 23.7);
          this.scene.add(cup);
          // Tight solid collider covering patio table + both chairs so you never stand through them!
          this.colliders.push(new THREE.Box3(new THREE.Vector3(tx - 1.2, 0.2, 22.9), new THREE.Vector3(tx + 1.2, 1.35, 24.3)));
        }
      }
      this.venueZones.push({ venueId: v.id, label: `Press E — Enter ${v.name}`, pos: new THREE.Vector3(cx, 0, 26.2), radius: 4.8 });
    });
    const sl = new THREE.PointLight('#ffcf90', 26, 46);
    sl.position.set(0, 5.5, 25);
    this.scene.add(sl);
    this.nightLights.push(sl);
  }

  // Working traffic signals at the plaza crossings (same timing the cars obey).
  private buildTrafficLights(): void {
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.5 });
    const full = signalGeometry(), post = signalGeometry(false), lens = new THREE.CircleGeometry(0.15, 18).rotateY(Math.PI);
    // Mast arms on the driver's right, and a second set on the far corner
    for (const d of [{ x: -33, z: 14.9, ry: 1, arm: true }, { x: 38, z: -14.9, ry: -1, arm: true }, { x: -33, z: -14.9, ry: 1, arm: false }, { x: 38, z: 14.9, ry: -1, arm: false }]) {
      const g = new THREE.Group();
      g.position.set(d.x, 0.1, d.z - 8.8 * d.ry);
      g.rotation.y = (d.ry * Math.PI) / 2;
      const body = new THREE.Mesh(d.arm ? full : post, metal);
      body.castShadow = true;
      g.add(body);
      const mk = (q: number): THREE.MeshBasicMaterial => {
        const mat = new THREE.MeshBasicMaterial();
        if (d.arm) { const l = new THREE.Mesh(lens, mat); l.position.set(-3.4, 5.85 - q * 0.4, -0.18); g.add(l); }
        const s = new THREE.Mesh(lens, mat);
        s.position.set(-8.8, 3.1 + (0.4 - q * 0.4) * 0.72, -0.4); s.scale.setScalar(0.72); g.add(s);
        return mat;
      };
      this.signalLamps.push({ r: mk(0), a: mk(1), g: mk(2) });
      this.scene.add(g);
      this.colliders.push(new THREE.Box3(new THREE.Vector3(d.x - 0.2, 0, d.z - 0.2), new THREE.Vector3(d.x + 0.2, 6, d.z + 0.2)));
    }
  }

  private updateTrafficLights(): void {
    const phase = this.simTime % 20;
    const state = phase > 14 ? 'red' : phase > 12.5 ? 'amber' : 'green';
    const on = { r: new THREE.Color(5, 0.35, 0.25), a: new THREE.Color(4.5, 2.4, 0.2), g: new THREE.Color(0.25, 4, 1.3) };
    const off = new THREE.Color('#2a1010');
    const offA = new THREE.Color('#2a2208');
    const offG = new THREE.Color('#082a14');
    for (const s of this.signalLamps) {
      s.r.color.copy(state === 'red' ? on.r : off);
      s.a.color.copy(state === 'amber' ? on.a : offA);
      s.g.color.copy(state === 'green' ? on.g : offG);
    }
  }

  // Everyday street life: hydrants, bins, mailboxes, bus shelters, a city bus
  private buildStreetLife(): void {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const hyd = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.32, 0.95, 8), new THREE.MeshStandardMaterial({ color: '#d1352b', roughness: 0.5 }), 24);
    const bin = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.38, 1.0, 10), new THREE.MeshStandardMaterial({ color: '#2f4f46', roughness: 0.6, metalness: 0.3 }), 24);
    const mail = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 1.3, 0.8), new THREE.MeshStandardMaterial({ color: '#1f4fa8', roughness: 0.5 }), 12);
    for (const m of [hyd, bin, mail]) m.userData.lift = true;
    hyd.userData.thing = 'fire hydrant'; bin.userData.thing = 'litter bin'; mail.userData.thing = 'postbox';
    let hi = 0, bi = 0, mi = 0;
    for (let x = -392; x <= 392; x += 24) {
      if (Math.abs(x + 44) < 14 || Math.abs(x - 240) < 14 || Math.abs(x + 240) < 14) continue;
      for (const z of [-16.2, 16.2]) {
        const k = Math.abs(Math.round(x / 24 + (z > 0 ? 7 : 3))) % 3;
        q.identity();
        if (k === 0 && hi < 24) { m4.compose(new THREE.Vector3(x + 3, 0.8, z), q, new THREE.Vector3(1, 1, 1)); hyd.setMatrixAt(hi++, m4); }
        else if (k === 1 && bi < 24) { m4.compose(new THREE.Vector3(x + 3, 0.82, z), q, new THREE.Vector3(1, 1, 1)); bin.setMatrixAt(bi++, m4); }
        else if (mi < 12) { m4.compose(new THREE.Vector3(x + 3, 1.0, z), q, new THREE.Vector3(1, 1, 1)); mail.setMatrixAt(mi++, m4); }
      }
    }
    hyd.count = hi; bin.count = bi; mail.count = mi;
    this.scene.add(hyd);
    this.scene.add(bin);
    this.scene.add(mail);

    // Bus shelters with grounded bench legs, glowing timetable board and solid colliders
    const frame = new THREE.MeshStandardMaterial({ color: '#2a2f3a', metalness: 0.6, roughness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#9fd3ff', transparent: true, opacity: 0.28, roughness: 0.1, metalness: 0.2 });
    const board = new THREE.MeshBasicMaterial({ color: '#7dd3fc' });
    for (const [sx, sz] of [[-12, 16.6], [58, -16.6], [-84, 16.6], [118, 16.6]]) {
      const g = new THREE.Group();
      const roof = new THREE.Mesh(new THREE.BoxGeometry(5, 0.2, 1.8), frame);
      roof.position.y = 2.7;
      g.add(roof);
      for (const px of [-2.4, 2.4]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.7, 0.12), frame);
        post.position.set(px, 1.35, 0);
        g.add(post);
      }
      const backZ = sz > 0 ? 0.8 : -0.8;
      const back = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.3, 0.06), glassMat);
      back.position.set(0, 1.5, backZ);
      g.add(back);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(3, 0.12, 0.6), new THREE.MeshStandardMaterial({ color: '#9c643a', roughness: 0.7 }));
      bench.position.set(0, 0.55, 0);
      g.add(bench);
      for (const lx of [-1.25, 1.25]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.52), frame);
        leg.position.set(lx, 0.275, 0);
        g.add(leg);
      }
      const tb = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.4, 0.1), board);
      tb.position.set(1.7, 1.6, sz > 0 ? 0.7 : -0.7);
      g.add(tb);
      g.position.set(sx, 0.3, sz);
      this.scene.add(g);
      this.colliders.push(
        new THREE.Box3(new THREE.Vector3(sx - 1.55, 0.2, sz - 0.36), new THREE.Vector3(sx + 1.55, 1.0, sz + 0.36)),
        new THREE.Box3(new THREE.Vector3(sx - 2.45, 0.2, sz + backZ - 0.12), new THREE.Vector3(sx + 2.45, 2.9, sz + backZ + 0.12))
      );
    }

    // City bus on the boulevard
    const bus = new THREE.Group(), busBody = new THREE.Mesh(buildTruck('bus'), carMaterial());
    busBody.castShadow = busBody.receiveShadow = true;
    bus.add(busBody);
    bus.userData.look = { kind: 'bus', color: '#ffffff', livery: 'plain' } satisfies CarLook;
    this.scene.add(bus);
    this.cars.push({ group: bus, half: 4.2, fixedZ: 6.2, y: 0.02, minX: -395, maxX: 395, dir: 1, posX: -260, speed: 15 });
  }

  // ---------- Player impairment / consequences, set each second by the game loop ----------
  private impTipsy = 0;
  private impLocked = false;
  private impImpounded = false;

  public setImpairment(tipsy: number, locked: boolean, impounded: boolean): void {
    this.impTipsy = tipsy;
    this.impLocked = locked;
    if (impounded !== this.impImpounded) {
      this.impImpounded = impounded;
      this.ownCar.group.visible = !impounded;
      if (impounded && this.isDriving && this.cur.own) this.haltCar(true);
    }
  }

  public isCarImpounded(): boolean {
    return this.impImpounded;
  }

  // ---------- Vehicles: your own GT plus whatever you have taken ----------
  private ownCar!: Vehicle;
  private taken: Vehicle | null = null;
  private targetCar: Vehicle | null = null;
  private cur!: Vehicle;
  private carSlip = 0;
  /** How fast the car is turning, its gear, and what its tyres and passengers are going through. */
  private heroSpin = 0; private carGear = 1; private shiftT = 0; private tyres = 0; private spinning = 0; private gAhead = 0; private gAcross = 0; private sway = 0;
  /** Wheels off the ground, and how fast it is going up. */
  private aloft = false; private airV = 0; private airT = 0; private climbV = 0; private carTilt = 0;
  /** Seconds in the seat: nobody drives off without the belt unless they have to. */
  private belted = 0;
  public get beltOn(): boolean { return this.isDriving && this.belted > 2.4; }
  /** Uses up the tank, and says so before it matters. */
  private burnFuel(metres: number): void {
    const v = this.cur, was = v.fuel, now = (v.fuel = Math.max(0, was - metres * THIRST));
    const where = 'Hold F at a petrol station to fill up, or pour in a jerry can.';
    if (was > 0 && now <= 0) this.onTip('Out of fuel', `Running on fumes: slower, and no boost. ${where}`);
    else if (was > 12 && now <= 12) this.onTip('Low on fuel', where);
    else if (now <= 0 && !this.dryTold) this.onTip('Out of fuel', `Running on fumes: slower, and no boost. ${where}`); // got in like that
    this.dryTold = now <= 0;
  }
  private dryTold = false;
  /** What you ask of the car, and what it does about it. */
  private steerCar(dt: number, gas: number, steer: number, hand: boolean, boost: number): void {
    const v = this.cur, own = v.own, spec = CARS[v.ride.kind], off = this.heroCarPos.z < LAND_Z && levelled(this.heroCarPos.x, this.heroCarPos.z).road > 8, big = v.ride.kind === 'suv';
    const tune = own ? this.carSpeedMult : 1, grip = this.getWeatherGrip() * (own ? 0.5 + this.carGripMult * 0.5 : 1) * (v.flat ? 0.72 : 1) * (off ? (big ? 0.84 : 0.66) : 1);
    const fit = fitness(spec, { fuel: v.fuel, hp: this.carHealthPct, flat: !!v.flat, wet: this.weatherLevel > 0.5, rough: off && !big, tune, boost }), top = fit.top;
    if (!this.belted && !this.rushing) playSfx('belt');
    this.belted += this.rushing && this.belted < 2.4 ? dt * 0.12 : dt;
    if (this.aloft) { this.heroSpin *= Math.exp(-0.5 * dt); this.tyres = this.spinning = 0; this.gAhead = this.gAcross = 0; return; }
    const g = gearAt(this.heroCarSpeed, top, this.carGear);
    if (g !== this.carGear) { if (g > this.carGear && gas > 0) { this.shiftT = 0.13; this.springs.bump(0.04); } this.carGear = g; }
    this.shiftT = Math.max(0, this.shiftT - dt);
    const s: CarState = { along: this.heroCarSpeed, side: this.carSlip, spin: this.heroSpin };
    if (Math.abs(s.along) > 0.6 || gas) s.along += 9.81 * Math.sin(this.carPitch) * dt; // hills count
    const f = drive(spec, s, { gas, steer, hand, grip, power: fit.power * (this.shiftT > 0 ? 0.25 : 1), top, drag: (off ? (big ? 0.7 : 1.7) : 0) + fit.drag }, dt, this.carGear);
    this.heroCarSpeed = s.along; this.carSlip = s.side; this.heroSpin = s.spin;
    this.tyres = Math.max(f.rear, f.front * 0.92); this.spinning = f.wheelspin; this.gAhead = f.ahead; this.gAcross = f.across;
  }
  /** Where that takes it, and what is in the way. */
  private moveCar(dt: number): { yF: number } {
    const p = this.heroCarPos, kind = this.cur.ride.kind, L = HULL[kind], mass = CARS[kind].mass, r = L[1] / 2 - 0.04, end = L[0] / 2 - r;
    const wide = p.z < LAND_Z ? FAR : WORLD_BOUNDS, s: CarState = { along: this.heroCarSpeed, side: this.carSlip, spin: this.heroSpin };
    let blow = 0, hx = 0, hz = 0, front = 0, scrape = 0, soft = false;
    const vel = (): [number, number] => [Math.sin(this.heroCarYaw) * s.along + Math.cos(this.heroCarYaw) * s.side, Math.cos(this.heroCarYaw) * s.along - Math.sin(this.heroCarYaw) * s.side];
    const felt = (into: number, share: number, nx: number, nz: number, at: number): void => {
      const hard = into * (0.35 + 0.65 * share);
      if (hard > blow) { blow = hard; hx = -nx; hz = -nz; front = at; }
      if (into < 2.5 && Math.abs(s.along) > 5) scrape = 1;
    };
    this.heroCarYaw += s.spin * dt;
    const n = Math.max(1, Math.ceil((Math.hypot(s.along, s.side) * dt) / 0.5)), h = dt / n;
    const near: Hull[] = [];
    this.hulls(p.x, p.z, 9, near, false);
    const posts: { x: number; z: number; r: number }[] = [];
    this.street.eachSolid(p.x, p.z, 7, () => {}, (x, z, q) => posts.push({ x, z, r: q }), (x, z) => posts.push({ x, z, r: 0.45 }));
    const firm = (x: number, z: number): boolean => { if (this.solids.floorAt(x, z, p.y) === null) return false; const b = this.solids.base(x, z); return b === null || b < p.y + STEP + 0.3; };
    const rings = L[0] > 7 ? [end, end / 3, -end / 3, -end] : [end, 0, -end];
    for (let k = 0; k < n; k++) {
      const [vx, vz] = vel(), nx = THREE.MathUtils.clamp(p.x + vx * h, wide.minX + 5, wide.maxX - 5), nz = THREE.MathUtils.clamp(p.z + vz * h, FAR.minZ + 5, WALK_MAX_Z), lost = !firm(p.x, p.z);
      if (lost || firm(nx, p.z)) p.x = nx; else felt(knockOn(s, this.heroCarYaw, mass, -Math.sign(vx), 0, 0, 0, Infinity, 0).into, 1, -Math.sign(vx), 0, 0);
      if (lost || firm(p.x, nz)) p.z = nz; else felt(knockOn(s, this.heroCarYaw, mass, 0, -Math.sign(vz), 0, 0, Infinity, 0).into, 1, 0, -Math.sign(vz), 0);
      for (const o of rings) {
        const cx = p.x + Math.sin(this.heroCarYaw) * o, cz = p.z + Math.cos(this.heroCarYaw) * o;
        // A slope is a slope, not a wall: feel along it from the middle of the car to this end
        let gy = Math.max(p.y, this.solids.floorAt(p.x, p.z, p.y + 0.2) ?? p.y);
        if (o && !this.aloft) for (const f of [0.5, 1]) gy = Math.max(p.y, this.solids.floorAt(p.x + (cx - p.x) * f, p.z + (cz - p.z) * f, gy) ?? gy);
        const w = this.wallAt(cx, gy, cz, r) ?? (p.y < 1.2 ? this.works?.contact(cx, cz, r) ?? null : null);
        if (w) {
          const out = Math.min(w.depth, 0.6); p.x += w.x * out; p.z += w.z * out;
          felt(knockOn(s, this.heroCarYaw, mass, w.x, w.z, 0, 0, Infinity, o).into, 1, w.x, w.z, o);
        }
        if (p.y < 1.4) for (const q of posts) { // lamps and palms give before a car does, but not by much
          const dx = cx - q.x, dz = cz - q.z, d = Math.hypot(dx, dz) || 0.01, need = r + q.r;
          if (d >= need) continue;
          p.x += (dx / d) * (need - d); p.z += (dz / d) * (need - d);
          felt(knockOn(s, this.heroCarYaw, mass, dx / d, dz / d, 0, 0, q.r === 0.45 ? 260 : 9000, o, 0.05).into, q.r === 0.45 ? 0.2 : 0.9, dx / d, dz / d, o);
        }
        for (const c of near) {
          if (Math.abs((c.y ?? 0) - p.y) > 1.3) continue;
          const t = CityWorld.touch(c, cx, cz, r);
          if (!t) continue;
          const out = Math.min(t.depth, 0.5); p.x += t.x * out; p.z += t.z * out;
          const [ux, uz] = vel(), closing = -((ux - c.vx) * t.x + (uz - c.vz) * t.z);
          if (closing <= 0) continue;
          const cop = this.crime.cars.find((q) => q === c.id), was = c.id, car = !cop && closing > 2.6 ? this.loosen(c) : null, other = car ? CARS[car.ride.kind].mass : cop ? 1900 : c.kind === 'box' ? 9000 : 2600;
          const hit = knockOn(s, this.heroCarYaw, mass, t.x, t.z, c.vx, c.vz, other, o, 0.12);
          felt(hit.into, other / (mass + other), t.x, t.z, o);
          if (car) {
            const q: CarState = car.slide ?? { along: Math.sin(car.yaw) * c.vx + Math.cos(car.yaw) * c.vz, side: Math.cos(car.yaw) * c.vx - Math.sin(car.yaw) * c.vz, spin: 0 };
            knockOn(q, car.yaw, other, -t.x, -t.z, ux, uz, mass, t.along, 0.12);
            car.slide = q; car.roll = 0; car.goes = 0; c.id = car; c.vx = Math.sin(car.yaw) * q.along + Math.cos(car.yaw) * q.side; c.vz = Math.cos(car.yaw) * q.along - Math.sin(car.yaw) * q.side;
            if (car.wait) car.wait = 2.6 + hit.into * 0.12;
            if (hit.into > 3) { const S = Math.sin(car.yaw), C = Math.cos(car.yaw); this.wearOf(car).hit(t.x * C - t.z * S, t.x * S + t.z * C, hit.into * 3.8); car.hp = Math.max(25, car.hp - hit.into * 2.4); if (was && was !== car) this.shunted(car, hit.into); }
          } else if (cop) this.crime.rammed(cop, -t.x, -t.z, hit.push, closing, Math.max(0, -(ux * t.x + uz * t.z)));
          else if (typeof c.id === 'function') { (c.id as () => void)(); soft = true; }
          else if (c.id && closing > 5) this.crime.commit('ram_police', true); // one of the beat's, parked up
        }
      }
    }
    this.heroCarSpeed = s.along; this.carSlip = s.side; this.heroSpin = s.spin;
    const yF = this.rideOver(dt);
    // What it cost
    if (this.impactCooldown > 0) this.impactCooldown -= dt;
    this.sparkWait -= dt;
    const S = Math.sin(this.heroCarYaw), C = Math.cos(this.heroCarYaw), side = hx * C - hz * S > 0 ? 1 : -1;
    if (scrape && !soft && blow < 3) {
      this.scrapeT -= dt;
      if (this.scrapeT <= 0) { this.scrapeT = 0.16; this.carFx.burst(this.skidAt.set(p.x + C * side * L[1] * 0.5 + S * front, p.y + 0.55, p.z - S * side * L[1] * 0.5 + C * front), 0.25); playSfx('scrape'); this.addShake(0.04); this.springs.bump((Math.random() - 0.5) * 0.12); }
    }
    if (blow > 2.6 && this.sparkWait <= 0) {
      this.sparkWait = 0.3;
      this.carFx.burst(new THREE.Vector3(p.x + hx * L[1] * 0.5 + S * front, p.y + 0.6, p.z + hz * L[1] * 0.5 + C * front), Math.min(1, blow / 22));
      this.addShake(Math.min(0.62, blow * 0.03)); this.springs.bump(-Math.min(0.9, blow * 0.045));
      thump(Math.min(1, blow / 13), 'metal', 1, side * 0.4); if (blow > 9) playSfx('glass');
      this.fright = Math.min(1, this.fright + blow * 0.04); if (blow > 12) this.deafen(Math.min(0.9, blow / 26));
      this.knockCar(hx, hz, blow * 3.8);
    }
    if (blow * 3.8 >= 30 && this.impactCooldown <= 0) { this.pendingImpactKmh = Math.max(this.pendingImpactKmh, blow * 3.8); this.impactCooldown = 1.5; }
    if (blow > 13.5 && front > 0 && hx * S + hz * C > 0.6 && this.belted < 2.4 && L[2] !== 'box' && !this.stage) this.throughGlass(blow);
    return { yF };
  }
  private scrapeT = 0;
  /** Wheels on whatever is under them: road, kerb, ramp or nothing at all. */
  private rideOver(dt: number): number {
    const p = this.heroCarPos, S = Math.sin(this.heroCarYaw), C = Math.cos(this.heroCarYaw), at = (o: number, q: number): number => this.solids.floorAt(p.x + S * o + C * q, p.z + C * o - S * q, p.y) ?? p.y;
    const yF = at(1.35, 0), yB = at(-1.35, 0), ground = Math.max((yF + yB) / 2, at(0, 0)) - 0.03, was = p.y;
    if (!this.aloft && ground < p.y - 0.3 && Math.abs(this.heroCarSpeed) > 6 && p.y - ground > 0.3 + STEP * 0.1) { this.aloft = true; this.airT = 0; this.airV = THREE.MathUtils.clamp(this.climbV, 0, 9); }
    if (this.aloft) {
      this.airT += dt; this.airV -= 15 * dt; p.y += this.airV * dt;
      this.carPitch += (THREE.MathUtils.clamp(-this.airV * 0.035, -0.28, 0.3) - this.carPitch) * this.ease(0.035);
      this.carTilt += (THREE.MathUtils.clamp(this.heroSpin * -0.12, -0.2, 0.2) - this.carTilt) * this.ease(0.03);
      if (p.y <= ground) {
        const v = -this.airV; p.y = ground; this.aloft = false; this.climbV = 0;
        if (v > 2.2) { this.springs.bump(-Math.min(1.5, v * 0.16)); this.addShake(Math.min(0.55, v * 0.04)); thump(Math.min(1, v / 11), 'metal', 1, 0); this.heroCarSpeed *= 1 - Math.min(0.2, v * 0.012); }
        if (v > 5) this.carFx.burst(this.skidAt.set(p.x - S * 1.6, p.y + 0.2, p.z - C * 1.6), Math.min(1, v / 12));
        if (v > 11 && this.impactCooldown <= 0) { this.pendingImpactKmh = Math.max(this.pendingImpactKmh, (v - 11) * 6 + 32); this.impactCooldown = 1.5; }
      }
    } else {
      p.y += (ground - p.y) * this.ease(ground > p.y ? 0.55 : 0.28);
      this.climbV += ((p.y - was) / Math.max(dt, 0.004) - this.climbV) * this.ease(0.3);
      this.carPitch += (Math.atan2(yB - yF, 2.7) - this.carPitch) * this.ease(0.25);
      this.carTilt += (Math.atan2(at(0, 0.8) - at(0, -0.8), 1.6) - this.carTilt) * this.ease(0.2);
    }
    return yF;
  }
  /** No belt, and the car has stopped. You have not. */
  private throughGlass(v: number): void {
    const S = Math.sin(this.heroCarYaw), C = Math.cos(this.heroCarYaw), p = this.heroCarPos.clone(), yaw = this.heroCarYaw;
    if (!this.toggleDriveCar() && this.isDriving) return;
    this.isDriving = false; this.heroCarSpeed = this.carSlip = this.heroSpin = 0; this.playerGroup.visible = true;
    this.playerPos.set(p.x + S * 0.75, p.y + 1.05, p.z + C * 0.75); this.playerYaw = yaw; this.camYaw = yaw + Math.PI - 1.15; this.camPitch = 0.5; this.snapCam = true;
    playSfx('glass'); this.deafen(0.9);
    this.flop({ by: 'thrown', yaw, force: 1.2, dead: false, facing: yaw }, S * v * 0.72, 2.4, C * v * 0.72, 1.4, 'front', 1.15);
    this.crime.onHurt(Math.min(70, 14 + (v - 13) * 4.5), 'the windscreen');
  }
  private street!: Streetscape;
  private traffic!: Traffic;
  public crime!: CrimeWorld;
  private slowT = 0;
  private stamina = 1;
  private winded = false;
  private robHold = 0;
  private robCd = new Map<string, number>();
  private outside = new THREE.Vector3();
  public onRob: ((venueId: string) => void) | null = null;

  public getStamina(): number {
    return this.stamina;
  }

  /** Police id of the car you left nearby. */
  public nearCarRide(): string {
    const v = [this.taken, ...this.left, this.ownCar].find((q) => q && Math.hypot(q.pos.x - this.playerPos.x, q.pos.z - this.playerPos.z) < 60);
    return v ? `car${v.id}` : '';
  }

  public onPlate: (text: string) => void = () => {};
  /** New number plates for whichever car you left nearby. Returns what it looks like, or null if none is close. */
  public replate(doIt: boolean): string | null {
    const near = [this.taken, ...this.left, this.ownCar].find((v) => v && v.hp > 0 && Math.hypot(v.pos.x - this.playerPos.x, v.pos.z - this.playerPos.z) < 60);
    if (!near) return null;
    const was = near.look;
    if (doIt) { near.id = ++this.carIds; near.plate = plateOf(50000 + near.id * 13); this.setPlate(near.group, near.plate); if (near.own) this.onPlate(near.plate); else near.look = near.look.replace(/[A-Z]{3} \d{3}$/, near.plate); }
    return was;
  }

  /** The state of whichever car you are in. */
  private wearOf(v: Vehicle): Wear { return (v.wear ??= new Wear(v.group.userData.car as CarRig)); }
  public onWear: ((s: WearSave) => void) | null = null;
  public loadWear(s: WearSave | undefined): void { if (s) this.wearOf(this.ownCar).load(s); }
  /** Good as new, inside and out. */
  public mendCar(): void { this.wearOf(this.ownCar).mend(); this.onWear?.(this.ownCar.wear!.save()); }
  public get carDirt(): number { return this.isDriving ? this.cur.wear?.dirt ?? 0 : 0; }
  public washCar(): void { this.wearOf(this.cur).wash(); if (this.cur.own) this.onWear?.(this.cur.wear!.save()); }
  /** Somebody out of the crowd: whoever is nearest, off either kind of pavement. */
  private takePasser(x: number, z: number, r: number): { x: number; z: number; ry: number; idx: number; who: number } | null {
    let n = -1;
    r = this.street.whoNear(x, z, r)?.d ?? r;
    this.walkers.forEach((w, i) => { const d = w.away ? 1e9 : Math.hypot(w.pos.x - x, w.pos.z - z); if (d < r) { r = d; n = i; } });
    if (n < 0) return this.street.takePerson(x, z, r + 0.01);
    const w = this.walkers[n];
    w.group.visible = false; w.away = 45;
    return { x: w.group.position.x, z: w.group.position.z, ry: w.group.rotation.y, idx: n, who: 1000 + n };
  }
  private rageCd = 0;
  private beatHit: { x: number; z: number } | null = null;
  /** You have hit somebody's car. It stops, it shows, and they get out. */
  /** Makes a real car out of one that was only passing, or only parked, so that it can be knocked about. */
  private loosen(h: Hull): Vehicle | null {
    if (h.id && typeof h.id === 'object') return [this.ownCar, this.taken, this.targetCar, ...this.left].find((v) => v === h.id) ?? null;
    let t: { x: number; z: number; ry: number; color: string; kind: RideKind } | null = null, plain = true, look: CarLook | undefined;
    if (!h.id) { const p = this.street.takeParked(h.x, h.z, 1); if (p) t = { ...p, kind: p.suv ? 'suv' : 'sedan' }; }
    else {
      t = this.traffic.take(h.x, h.z, 1.5); plain = false;
      if (!t) {
        const k = this.cars.find((q) => q.y < 1 && !(q.half && q.half > 4) && Math.hypot(q.posX - h.x, (q.z ?? q.fixedZ) - h.z) < 2.8);
        look = k?.group.userData.look as CarLook | undefined;
        if (!k || !look || look.livery === 'police') return null;
        t = { x: k.posX, z: k.z ?? k.fixedZ, ry: k.group.rotation.y, color: look.color, kind: look.kind };
        k.posX = k.dir > 0 ? k.minX : k.maxX;
      }
    }
    if (!t) return null;
    const car = this.makeTaken(t, look ?? { kind: t.kind, color: t.color, livery: 'plain' });
    if (!plain) { (car.group.userData.car as CarRig).driver.visible = true; car.wait = 2.6; }
    this.left.push(car);
    while (this.left.length > 7) { const old = this.left.find((q) => q !== this.cur && q !== car)!; this.left.splice(this.left.indexOf(old), 1); this.scrap(old); }
    return car;
  }
  /** Hard enough to matter to whoever was in it: they get out and say so. */
  private shunted(car: Vehicle, v: number): void {
    this.beat?.saw('crash');
    if (this.rageCd > 0 || this.crime.wanted.stars > 2 || !car.wait) return;
    this.rageCd = 9; car.wait = 0;
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw), at = car.pos.clone();
    this.later(1.1, () => { // once it has stopped moving
      if (!this.left.includes(car) || car === this.cur) return;
      at.copy(car.pos);
      const side = [1, -1].find((q) => !this.collidesAt(at.x + c * 1.9 * q, 0.1, at.z - s * 1.9 * q, 0.4)) ?? 1;
      (car.group.userData.car as CarRig).driver.visible = false;
      this.crime.driverOut(at.x + c * 1.9 * side, at.z - s * 1.9 * side, 3000 + Math.floor(Math.random() * 900), Math.round((120 + v * 42) / 10) * 10, () => { if (this.left.includes(car)) { car.goes = 0.1; (car.group.userData.car as CarRig).driver.visible = true; } });
    });
  }
  private jobs: { at: number; f: () => void }[] = [];
  private later(sec: number, f: () => void): void { this.jobs.push({ at: this.simTime + sec, f }); }

  private solidsNear: Solid[] = [];
  /** What a round bumper of this size is pressing against here, which way is out, and how far. */
  private wallAt(x: number, y: number, z: number, r: number): { x: number; z: number; depth: number } | null {
    let nx = 0, nz = 0, depth = 0;
    const lo = y + STEP + 1e-3, hi = y + 1.4, try1 = (pen: number, ax: number, az: number): void => { if (pen > depth) { depth = pen; nx = ax; nz = az; } };
    const box = (lx: number, lz: number, hw: number, hd: number, c: number, s: number): void => {
      const ex = lx - THREE.MathUtils.clamp(lx, -hw, hw), ez = lz - THREE.MathUtils.clamp(lz, -hd, hd), d = Math.hypot(ex, ez);
      let ax: number, az: number, pen: number;
      if (d > 1e-5) { pen = r - d; ax = ex / d; az = ez / d; } else if (hw - Math.abs(lx) < hd - Math.abs(lz)) { pen = r + hw - Math.abs(lx); ax = Math.sign(lx) || 1; az = 0; } else { pen = r + hd - Math.abs(lz); ax = 0; az = Math.sign(lz) || 1; }
      if (pen > 0) try1(pen, ax * c + az * s, -ax * s + az * c);
    };
    this.solidsNear.length = 0; this.solids.around(x, z, r, this.solidsNear);
    for (const q of this.solidsNear) {
      if (q.y1 <= lo || q.y0 >= hi || q.y1 - q.y0 <= 0.02) continue;
      const dx = x - q.x, dz = z - q.z;
      if (q.round) { const k = Math.hypot(dx / q.hw, dz / q.hd), gx = dx / (q.hw * q.hw), gz = dz / (q.hd * q.hd), g = Math.hypot(gx, gz) || 1; try1(r - (k * (k - 1)) / g, gx / g, gz / g); }
      else box(dx * q.c - dz * q.s, dx * q.s + dz * q.c, q.hw, q.hd, q.c, q.s);
    }
    for (const b of this.colliders) {
      if (b.min.x > x + r || b.max.x < x - r || b.min.z > z + r || b.max.z < z - r || b.max.y < y + 0.18 || b.min.y > y + 1.75 || COARSE.has(b)) continue;
      box(x - (b.min.x + b.max.x) / 2, z - (b.min.z + b.max.z) / 2, (b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2, 1, 0);
    }
    return depth > 0 ? { x: nx, z: nz, depth } : null;
  }
  /** Is this round thing touching that car? Which way is out, and how far along its length. */
  private static touch(h: Hull, x: number, z: number, r: number): { x: number; z: number; depth: number; along: number } | null {
    const s = Math.sin(h.yaw), c = Math.cos(h.yaw), dx = x - h.x, dz = z - h.z, a = dx * s + dz * c, b = dx * c - dz * s, hl = h.len / 2 - 0.18, hw = h.wide / 2 - 0.06;
    const ea = a - THREE.MathUtils.clamp(a, -hl, hl), eb = b - THREE.MathUtils.clamp(b, -hw, hw), d = Math.hypot(ea, eb);
    let na: number, nb: number, depth: number;
    if (d > 1e-5) { if (d >= r) return null; na = ea / d; nb = eb / d; depth = r - d; } else if (hw - Math.abs(b) < hl - Math.abs(a)) { na = 0; nb = Math.sign(b) || 1; depth = r + hw - Math.abs(b); } else { na = Math.sign(a) || 1; nb = 0; depth = r + hl - Math.abs(a); }
    return { x: na * s + nb * c, z: na * c - nb * s, depth, along: a };
  }
  /** A car with nobody steering it, shoved and still going. */
  private slideOn(v: Vehicle, dt: number): void {
    const q = v.slide!, S = Math.sin(v.yaw), C = Math.cos(v.yaw), sp = Math.hypot(q.along, q.side);
    if (sp < 0.12 && Math.abs(q.spin) < 0.08) { v.slide = null; return; }
    const drop = Math.min(1, ((v.wait ? 5.2 : 6.2) * dt) / Math.max(0.01, Math.abs(q.along))), scrub = Math.min(1, (8.8 * dt) / Math.max(0.01, Math.abs(q.side)));
    q.along -= q.along * drop; q.side -= q.side * scrub; q.spin *= Math.exp(-2.6 * dt);
    v.pos.x += (S * q.along + C * q.side) * dt; v.pos.z += (C * q.along - S * q.side) * dt; v.yaw += q.spin * dt;
    const L = HULL[v.ride.kind], r = L[1] / 2, o = L[0] / 2 - r;
    for (const k of [o, -o]) {
      const w = this.wallAt(v.pos.x + Math.sin(v.yaw) * k, v.pos.y, v.pos.z + Math.cos(v.yaw) * k, r);
      if (!w) continue;
      v.pos.x += w.x * w.depth; v.pos.z += w.z * w.depth;
      const hit = knockOn(q, v.yaw, CARS[v.ride.kind].mass, w.x, w.z, 0, 0, Infinity, k);
      if (hit.into > 2) { const far = Math.hypot(v.pos.x - this.focusX, v.pos.z - this.focusZ); thump(Math.min(1, hit.into / 12), 'metal', far, this.panOf(v.pos.x, v.pos.z)); this.wearOf(v).hit(-(w.x * C - w.z * S), -(w.x * S + w.z * C), hit.into * 3.8); }
    }
    v.pos.y = this.solids.floorAt(v.pos.x, v.pos.z, v.pos.y + 0.1) ?? v.pos.y;
    v.group.position.copy(v.pos); v.group.rotation.y = v.yaw; (v.group.userData.car as CarRig).drive.uSpin.value += (q.along * dt) / 0.35;
  }
  private stepLeft(dt: number): void {
    this.rageCd = Math.max(0, this.rageCd - dt);
    for (const j of this.jobs.filter((q) => q.at <= this.simTime)) { this.jobs.splice(this.jobs.indexOf(j), 1); j.f(); }
    for (const v of new Set([...this.left, this.taken, this.ownCar, this.targetCar])) {
      if (!v || (v === this.cur && this.isDriving)) { if (v) { v.slide = null; v.wait = 0; } continue; }
      if (v.slide) this.slideOn(v, dt);
      else if (v.wait && (v.wait -= dt) <= 0) { v.wait = 0; if (this.left.includes(v)) v.goes = 0.1; } // shaken, but still going to work
    }
    for (const v of [...this.left, this.taken, this.ownCar]) if (v?.roll && v !== null) { // nobody at the wheel
      if (v === this.cur && this.isDriving) { v.roll = 0; continue; }
      const x = v.pos.x + Math.sin(v.yaw) * v.roll * dt, z = v.pos.z + Math.cos(v.yaw) * v.roll * dt;
      if (this.collidesAt(x + Math.sin(v.yaw) * 2 * Math.sign(v.roll), v.pos.y, z + Math.cos(v.yaw) * 2 * Math.sign(v.roll), 1.2)) { if (Math.abs(v.roll) > 5) { playSfx('crash'); this.wearOf(v).hit(0, Math.sign(v.roll), Math.abs(v.roll) * 3.8); } v.roll = 0; continue; }
      v.pos.x = x; v.pos.z = z; v.yaw += Math.sin(this.simTime) * 0.002 * v.roll * dt * 6; v.roll *= Math.pow(0.45, dt);
      v.group.position.copy(v.pos); v.group.rotation.y = v.yaw; (v.group.userData.car as CarRig).drive.uSpin.value += (v.roll * dt) / 0.35;
      if (Math.abs(v.roll) < 0.3) v.roll = 0;
    }
    for (const v of [...this.left]) {
      if (!v.goes || v === this.cur) continue;
      v.goes = Math.min(9, v.goes + dt * 2.5);
      const yaw = Math.round(v.yaw / (Math.PI / 2)) * (Math.PI / 2);
      v.yaw += Math.atan2(Math.sin(yaw - v.yaw), Math.cos(yaw - v.yaw)) * Math.min(1, dt);
      v.pos.x += Math.sin(v.yaw) * v.goes * dt; v.pos.z += Math.cos(v.yaw) * v.goes * dt;
      v.group.position.copy(v.pos); v.group.rotation.y = v.yaw;
      (v.group.userData.car as CarRig).drive.uSpin.value += (v.goes * dt) / 0.35;
      const d = Math.hypot(v.pos.x - this.focusX, v.pos.z - this.focusZ);
      if (d > 110 || (d > 30 && this.collidesAt(v.pos.x, 0.1, v.pos.z, 1.2))) { this.left.splice(this.left.indexOf(v), 1); this.scrap(v); }
    }
  }
  /** Something solid met the bodywork, from this side. */
  private knockCar(wx: number, wz: number, kmh: number): void {
    const s = Math.sin(this.heroCarYaw), c = Math.cos(this.heroCarYaw);
    this.wearOf(this.cur).hit(wx * c - wz * s, wx * s + wz * c, kmh);
    if (this.cur.own) this.onWear?.(this.cur.wear!.save());
  }

  public inTakenCar(): boolean {
    return this.isDriving && !this.cur.own;
  }

  /** Damage to a car that is not yours: no insurance, no lawsuit, it just dies. */
  public damageTaken(kmh: number): void {
    this.cur.hp = Math.max(0, this.cur.hp - Math.max(4, (kmh - 20) * 0.7));
    this.carHealthPct = this.cur.hp;
    if (this.cur.hp <= 0) {
      this.carWrecked = true;
      this.haltCar(true);
    }
  }

  private carIds = 0;
  /** A vehicle to drive, exactly as it looked on the road: same body, same paint, same markings. */
  private makeTaken(at: { x: number; z: number; ry: number; plate?: string }, ride: CarLook, name = `the ${rideWord(ride)}`, target = false): Vehicle {
    const group = this.createRide(ride);
    group.position.set(at.x, 0.02, at.z);
    group.rotation.y = at.ry;
    this.scene.add(group);
    const look = target ? 'marked car' : ride.kind === 'bus' ? 'city bus' : `${ride.kind === 'van' ? 'white' : paintName(ride.color)} ${rideWord(ride)}`;
    const plate = at.plate ?? plateOf(200 + this.carIds * 7);
    this.setPlate(group, plate);
    return { id: ++this.carIds, ride, plate, look: target ? look : `${look} ${plate}`, group, pos: new THREE.Vector3(at.x, 0.02, at.z), yaw: at.ry, hp: 100, own: false, name, target, fuel: 30 + Math.random() * 65 };
  }

  /** Cars you got out of stay where you left them. Only the oldest are towed away. */
  private left: Vehicle[] = [];
  private setTaken(v: Vehicle): void {
    if (this.taken && this.taken !== v) this.left.push(this.taken);
    this.left = this.left.filter((q) => q !== v);
    while (this.left.length > 4) this.scrap(this.left.shift()!);
    this.taken = v;
  }
  private leftNear(): Vehicle | null {
    return this.left.find((v) => v.hp > 0 && Math.hypot(v.pos.x - this.playerPos.x, v.pos.z - this.playerPos.z) < 4) ?? null;
  }

  /** Somebody left a car running for you. */
  public leaveGetaway(x: number, z: number, color = '#2f3b46', name = 'the getaway car', ry = 0): void {
    this.setTaken(this.makeTaken({ x, z, ry }, { kind: 'sedan', color, livery: 'plain' }, name));
  }

  private useVehicle(v: Vehicle): void {
    this.cur.yaw = this.heroCarYaw;
    this.cur.hp = this.carHealthPct;
    this.cur = v;
    this.heroCarGroup = v.group;
    this.heroCarPos = v.pos;
    this.heroCarYaw = v.yaw;
    this.heroCarSpeed = 0;
    this.carSlip = this.heroSpin = this.airV = 0; this.aloft = false; v.slide = null; v.wait = v.goes = 0;
    this.carHealthPct = v.hp;
    this.carWrecked = v.hp <= 0;
  }

  private scrap(v: Vehicle | null): void {
    if (!v) return;
    if (this.cur === v) this.useVehicle(this.ownCar);
    this.scene.remove(v.group);
  }

  /** What you could get into from here, nearest first. */
  private carInReach(): { kind: 'own' | 'taken' | 'left' | 'target' | 'parked' | 'moving' | 'core'; label: string } | null {
    const p = this.playerPos;
    const d = (v: Vehicle | null): number => (v ? Math.hypot(v.pos.x - p.x, v.pos.z - p.z) : 1e9);
    if (d(this.targetCar) < 4) return { kind: 'target', label: 'Press E — Steal the marked car' };
    if (d(this.taken) < 4 && this.taken!.hp > 0) return { kind: 'taken', label: `Press E — Drive ${this.taken!.name}` };
    { const l = this.leftNear(); if (l) return { kind: 'left', label: `Press E — Drive ${l.name}` }; }
    if (!this.impImpounded && d(this.ownCar) < 6.8) return { kind: 'own', label: 'Press E — Drive AVERON GT Supercar' };
    const t = this.traffic.near(p.x, p.z, 4.4), k = this.street.parkedNear(p.x, p.z, 3.5);
    if (k && !(t && Math.hypot(t.x - p.x, t.z - p.z) < Math.hypot(k.x - p.x, k.z - p.z))) return { kind: 'parked', label: 'Press E — Steal parked car' }; // whichever you are closest to
    { if (t) return { kind: 'moving', label: `Press E — Take the ${HANDLING[t.kind].word} from its driver` }; }
    { const c = this.coreCarNear(4.4); if (c) return { kind: 'core', label: `Press E — Take the ${rideWord(c.group.userData.look as CarLook)} from its driver` }; }
    return null;
  }

  private coreCarNear(r: number): CarAgent | null {
    let best: CarAgent | null = null;
    for (const c of this.cars) if (c.y < 1) { const d = Math.hypot(Math.max(0, Math.abs(c.posX - this.playerPos.x) - (c.half ?? 0)), (c.z ?? c.fixedZ) - this.playerPos.z); if (d < r) { r = d; best = c; } }
    return best;
  }

  /** A police car or officer close enough to worry people. */
  private policeNear(x: number, z: number, r: number): boolean {
    return !!this.crime && (this.crime.cars.some((c) => Math.hypot(c.x - x, c.z - z) < r) || this.crime.officers(x, z, r));
  }

  private crowdNear(x: number, z: number, r: number): number {
    let n = this.street.countPeople(x, z, r);
    for (const w of this.walkers) if (!w.away && Math.hypot(w.pos.x - x, w.pos.z - z) < r) n++;
    return n;
  }

  /** The police on an ordinary day. */
  public beat: Beat | null = null;
  public speedLimit(): number { return limitAt(this.heroCarPos.x, this.heroCarPos.z); }
  private setPlate(g: THREE.Group, text: string): void {
    const shell = (g.userData.car as CarRig).shell, old = shell.children.find((o) => o.userData.plate);
    if (old) shell.remove(old);
    const m = plateMesh((g.userData.look as CarLook).kind, text);
    m.userData.plate = text; m.userData.panel = 'trim';
    shell.add(m);
  }
  /** What it says on your own car. */
  public setOwnPlate(text: string): void { this.setPlate(this.ownCar.group, text); this.ownCar.plate = text; }
  // ---------- Bodies with weight ----------
  bodies!: Bodies;
  private asSolid = new WeakMap<THREE.Box3, Solid>();
  private grounds(): Grounds {
    const inside = (x: number, z: number): InteriorDef | null => {
      const d = this.interiorId ? this.interiors.get(this.interiorId) : null, b = d?.bounds;
      return d && b && x > b.minX - 4 && x < b.maxX + 4 && z > b.minZ - 4 && z < b.maxZ + 4 ? d : null;
    };
    const boxes = (list: THREE.Box3[], x: number, z: number, r: number, out: Solid[]): void => {
      for (const b of list) {
        if (b.min.x > x + r || b.max.x < x - r || b.min.z > z + r || b.max.z < z - r || COARSE.has(b)) continue;
        let q = this.asSolid.get(b);
        if (!q) this.asSolid.set(b, (q = { x: 0, z: 0, hw: 0, hd: 0, y0: 0, y1: 0, c: 1, s: 0, round: false }));
        q.x = (b.min.x + b.max.x) / 2; q.z = (b.min.z + b.max.z) / 2; q.hw = (b.max.x - b.min.x) / 2; q.hd = (b.max.z - b.min.z) / 2; q.y0 = b.min.y; q.y1 = b.max.y; // doors move
        out.push(q);
      }
    };
    return {
      base: (x, z) => (inside(x, z) ? 0.02 : this.solids.base(x, z)),
      near: (x, z, r, out) => {
        const d = inside(x, z);
        if (d) { d.solids.around(x, z, r, out); boxes(d.colliders, x, z, r, out); return; }
        this.solids.around(x, z, r, out); boxes(this.colliders, x, z, r, out);
        const thin = (px: number, pz: number, hw: number, hd: number, y1: number, ry: number, round: boolean): void => { out.push({ x: px, z: pz, hw, hd, y0: 0, y1, c: Math.cos(ry), s: Math.sin(ry), round }); };
        this.street.eachSolid(x, z, r, () => {}, (px, pz, R, h) => thin(px, pz, R, R, h, 0, true), (px, pz, ry) => thin(px, pz, 0.86, 0.24, 0.62, ry, false));
      },
      cars: (x, z, r, out) => { if (!inside(x, z)) this.hulls(x, z, r, out); },
    };
  }
  /** Every car near here, moving or not. */
  private hulls(x: number, z: number, r: number, out: Hull[], mine = true): void {
    const add = (cx: number, cz: number, yaw: number, v: number, kind: RideKind, id: unknown, y = 0, len = 0): void => {
      if (Math.abs(cx - x) > r + 5 || Math.abs(cz - z) > r + 5) return;
      out.push({ x: cx, z: cz, y, yaw, len: len || HULL[kind][0], wide: HULL[kind][1], kind: HULL[kind][2], vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v, id });
    };
    for (const v of new Set([this.ownCar, this.taken, this.targetCar, ...this.left])) {
      if (!v || (v.own && this.impImpounded)) continue;
      const on = v === this.cur && this.isDriving;
      if (on && !mine) continue;
      if (on) out.push({ x: this.heroCarPos.x, z: this.heroCarPos.z, y: this.heroCarPos.y, yaw: this.heroCarYaw, len: HULL[v.ride.kind][0], wide: HULL[v.ride.kind][1], kind: HULL[v.ride.kind][2], vx: Math.sin(this.heroCarYaw) * this.heroCarSpeed + Math.cos(this.heroCarYaw) * this.carSlip, vz: Math.cos(this.heroCarYaw) * this.heroCarSpeed - Math.sin(this.heroCarYaw) * this.carSlip, id: v });
      else {
        add(v.pos.x, v.pos.z, v.yaw, v.goes || v.roll || 0, v.ride.kind, v, v.pos.y);
        const q = v.slide, h = out[out.length - 1];
        if (q && h?.id === v) { h.vx = Math.sin(v.yaw) * q.along + Math.cos(v.yaw) * q.side; h.vz = Math.cos(v.yaw) * q.along - Math.sin(v.yaw) * q.side; }
      }
    }
    this.traffic.around(x, z, r + 6, (c) => add(c.x, c.z, c.ry, c.v, c.kind === 1 ? 'bus' : c.kind === 2 ? 'van' : c.tall ? 'suv' : 'sedan', c.stop));
    if (z < LAND_Z + 40) this.out.around(x, z, r + 6, (c) => add(c.x, c.z, c.ry, c.v, 'sedan', c.stop, this.solids.floorAt(c.x, c.z, this.isDriving ? this.heroCarPos.y : this.playerPos.y, 2) ?? 0));
    for (const k of this.cars) if (k.y < 1) add(k.posX, k.z ?? k.fixedZ, k.group.rotation.y, k.speed * (k.v ?? 1), ((k.group.userData.look as CarLook | undefined)?.kind) ?? (k.half && k.half > 3 ? 'bus' : 'sedan'), () => { k.held = 7; }, 0, k.half && k.half > 3 ? k.half * 2 + 2.5 : 0);
    for (const c of this.crime.cars) add(c.x, c.z, c.yaw, c.speed, 'sedan', c);
    for (const c of this.beat?.bodywork() ?? []) add(c.x, c.z, c.yaw, 0, 'sedan', c);
    this.street.eachSolid(x, z, r, (cx, cz, ry, suv) => add(cx, cz, ry, 0, suv ? 'suv' : 'sedan', null), () => {}, () => {});
  }
  /** Real sounds from real contacts: a knee, a shoulder, a head on a bonnet. */
  private thud(d: Doll, v: number, part: number, car: boolean): void {
    const at = d.spot(part, new THREE.Vector3()), far = at.distanceTo(this.camera.position);
    if (far > 60) return;
    const heavy = part === 0 || part === 1, k = Math.min(1, v / (heavy ? 5 : 9));
    if (k < 0.16) return;
    thump(k * (heavy ? 1 : 0.55), car ? 'metal' : d.wet ? 'water' : at.z < LAND_Z ? 'soft' : 'hard', far, this.panOf(at.x, at.z));
    if (heavy && far < 14) this.addShake(k * 0.05 * (1 - far / 14));
    if (car && heavy && v > 4) { const c = d.struck; if (c && typeof c === 'object' && 'ride' in (c as object)) { const w = c as Vehicle, dx = at.x - w.pos.x, dz = at.z - w.pos.z, l = Math.hypot(dx, dz) || 1, s = Math.sin(w.yaw), q = Math.cos(w.yaw); this.wearOf(w).hit((dx * q - dz * s) / l, (dx * s + dz * q) / l, Math.min(60, v * 3)); } }
  }
  /** One that was meant for you. */
  private whizz(x: number, z: number): void { playAt('whiz', 1, -this.panOf(x, z)); this.fright = Math.min(1, this.fright + 0.3); this.addShake(0.02); }
  /** Hit, in first person: it knocks your view aside. The number is where it came from, clockwise from straight ahead. */
  public onSting: (from: number) => void = () => {};
  private flinch = { x: 0, z: 0 };
  private sting(yaw: number, force: number): void {
    if (!this.throughEyes || this.sprawl) return;
    const from = this.camYaw - yaw, k = Math.min(1.4, force) * (this.guns.aiming ? 0.6 : 1);
    this.flinch.x = Math.cos(from) * 0.045 * k; this.flinch.z = Math.sin(from) * 0.075 * k;
    this.onSting(from);
  }
  /** Everything you feel rather than see: pulse, breath, ears and eyes. */
  private senses(dt: number): void {
    const hp = this.myHealth, d = this.dying, out = !this.stage && !this.intro;
    this.fright = Math.max(0, this.fright - dt * 0.11);
    this.ringing = Math.max(0, this.ringing - dt * 0.28);
    const low = Math.max(0, (34 - hp) / 34), tired = 1 - this.stamina, rate = d ? Math.max(26, 128 - d.t * 34) : 64 + this.fright * 62 + tired * 58 + low * 46;
    const loud = !out ? 0 : d ? 1 : Math.min(1, Math.max(low * 1.15, (this.fright - 0.3) * 1.1, (tired - 0.55) * 0.9));
    if ((this.pulse += (dt * rate) / 60) >= 1) { this.pulse %= 1; if (loud > 0.06) { heartbeat(loud, rate); this.throb = loud; if (loud > 0.55) rumble(loud * 0.3, 70); } }
    this.throb = Math.max(0, this.throb - dt * 2.6);
    // Out of breath, and in the cold you can see it
    const work = this.isDriving || this.swimming || d ? 0 : Math.max(0, tired - 0.42) * 1.5 + (low > 0.4 ? 0.3 : 0);
    if ((this.lungs += dt * (0.27 + tired * 0.5)) >= 1) {
      this.lungs %= 1;
      if (work > 0.05 && out && !this.interiorId) breathe(Math.min(1, work));
      if (this.year.look.cold > 0.3 && !this.isDriving && !this.interiorId && !this.swimming && out && this.playerHead) this.carFx.mist(this.playerHead.getWorldPosition(this.skidAt), this.playerYaw, 0.5 + tired);
    }
    this.sigh = Math.sin(this.lungs * Math.PI * 2) * (0.006 + tired * 0.022) * (this.isDriving ? 0 : 1);
    const dull = d ? Math.min(0.96, 0.35 + d.t * 0.35) : Math.max(this.ringing * 0.9, low > 0.45 ? (low - 0.45) * 0.8 : 0);
    setEars(dull);
    if (this.picture) { const k = d ? Math.min(1, 0.2 + d.t * 0.22) : out ? low * 0.8 : 0; this.picture.faint += (k - this.picture.faint) * Math.min(1, dt * 4); this.picture.throb = this.throb; }
  }
  private pulse = 0; private throb = 0; private lungs = 0; private ringing = 0; private sigh = 0;
  /** Something very loud, very close. */
  private deafen(k: number): void { if (k > 0.35 && this.ringing < 0.25) ringOut(k); this.ringing = Math.min(1, Math.max(this.ringing, k)); }
  /** How shaken up you are, 0 to 1: near misses, crashes, people pointing things at you. */
  fright = 0;
  /** Left or right of where you are looking, -1 to 1. */
  private panOf(x: number, z: number): number { const dx = x - this.camera.position.x, dz = z - this.camera.position.z, l = Math.hypot(dx, dz) || 1, e = this.camera.matrixWorld.elements; return ((dx * e[0] + dz * e[2]) / l) * 0.8; }
  /** Your car against a person: they get the worst of it, but you feel it. */
  private ranInto(x: number, z: number, v: number): void {
    const dx = x - this.heroCarPos.x, dz = z - this.heroCarPos.z, l = Math.hypot(dx, dz) || 1;
    this.knockCar(dx / l, dz / l, Math.min(34, v * 1.6));
    this.heroCarSpeed *= 1 - Math.min(0.16, 90 / 1400 + v * 0.002);
    this.springs.bump(-Math.min(0.5, v * 0.025)); this.addShake(Math.min(0.32, 0.06 + v * 0.012));
    thump(Math.min(1, v / 14), 'metal', 1, 0);
  }

  private setupCrime(): void {
    const look = new THREE.Vector3();
    this.boarding = new Boarding(() => this.me, this.playerPos, (h, sw) => this.applyGait(h.leftArm, h.rightArm, h.leftLeg, h.rightLeg, sw));
    this.leaf = new Leaf(this.scene);
    this.bodies = new Bodies(this.grounds());
    this.bodies.onThud = (d, v, part, car) => this.thud(d, v, part, car);
    this.crime = new CrimeWorld({
      scene: this.scene, bodies: this.bodies,
      crowdAt: (test) => {
        let at: { x: number; z: number } | null = null;
        this.street.eachPerson((x, z) => { if (!at && test(x, z)) at = { x, z }; });
        if (!at) for (const w of this.walkers) if (!w.away && test(w.group.position.x, w.group.position.z)) { at = { x: w.group.position.x, z: w.group.position.z }; break; }
        return at;
      },
      struck: (x, z, v) => this.ranInto(x, z, v),
      felt: (blow) => { this.felt = { blow, at: this.simTime }; this.sting(blow.yaw, blow.force); },
      nearMiss: (x, z) => this.whizz(x, z),
      floor: (move, yaw) => this.flatten(move, yaw),
      slapped: (side) => { if (Math.random() < 0.85) this.crime.blood.hand(this.me, side); this.addShake(0.09); this.onSlap(); },
      route: (ax, az, bx, bz) => this.solids.walk(ax, az, bx, bz),
      player: () => {
        const v = this.isDriving ? this.heroCarPos : this.interiorId ? this.outside : this.playerPos;
        return {
          x: v.x, y: v.y, z: v.z, yaw: this.isDriving ? this.heroCarYaw : this.playerYaw, driving: this.isDriving, speed: this.isDriving ? this.heroCarSpeed : 0,
          ride: this.isDriving ? `car${this.cur.id}` : this.port?.mode === 'helm' ? 'boat' : this.air?.flying ? 'plane' : 'foot',
          rideName: this.isDriving ? this.cur.look : this.port?.mode === 'helm' ? 'boat' : this.air?.flying ? 'light aircraft' : 'on foot',
          inCar: this.isDriving ? (this.cur.target ? 'target' : this.cur.own ? 'own' : 'taken') : '',
          indoors: this.interiorId ? (this.interiorId.startsWith('home:') || ['underworld', 'downside', 'ninth'].includes(this.interiorId) ? 'home' : 'indoors') : this.air?.up && this.playerPos.y > 25 ? 'indoors' : 'none', // up there, nobody can lay a hand on you
        };
      },
      camera: () => { this.camera.getWorldDirection(look); return { x: this.camera.position.x, z: this.camera.position.z, dx: look.x, dz: look.z }; },
      lineClear: (ax, az, bx, bz, y) => this.clearView(new THREE.Vector3(ax, y, az), bx, y, bz, 0.05) >= 1,
      blocked: (x, z, r) => { const y = this.solids.floorAt(x, z, 0.1); return y === null || this.collidesAt(x, Math.max(0.1, y), z, r); },
      ground: (x, z) => this.standY(x, z),
      gait: (h, sw) => this.applyGait(h.leftArm, h.rightArm, h.leftLeg, h.rightLeg, sw),
      police: () => this.makePoliceModel(),
      key: (c) => this.keys.has(c),
      takePerson: (x, z, r) => {
        const d = this.shady.taken(x, z, r);
        if (d) { this.onShadyHit?.(d.spec.id); return { x: d.x, z: d.z, ry: d.yaw, idx: d.spec.idx, wear: { jacket: d.spec.jacket, pants: d.spec.pants, hat: d.spec.hat } }; }
        return this.takePasser(x, z, r);
      },
      whoNear: (x, z, r) => {
        const s = this.street.whoNear(x, z, r);
        let best = s ? s.d : r, who = s ? s.who : -1;
        this.walkers.forEach((w, i) => { const d = w.away ? 1e9 : Math.hypot(w.pos.x - x, w.pos.z - z); if (d < best) { best = d; who = 1000 + i; } });
        return who < 0 ? null : { who, d: best };
      },
      takePasser: (x, z, r) => this.takePasser(x, z, r),
      kickCar: (x, z) => {
        const dx = x - this.heroCarPos.x, dz = z - this.heroCarPos.z, l = Math.hypot(dx, dz) || 1;
        this.knockCar(dx / l, dz / l, 14); this.springs.bump(0.3); this.addShake(0.12); playSfx('punch');
      },
      witnesses: (x, z, r) => this.crowdNear(x, z, r),
      faces: (r) => this.bystanders(r),
      panic: (x, z, r) => {
        this.street.panic(x, z, r);
        for (const w of this.walkers) if (Math.hypot(w.pos.x - x, w.pos.z - z) < r) w.panic = 6;
      },
      marker: (o) => this.setObjective(o),
      spawnTarget: (x, z, ry) => {
        this.scrap(this.targetCar);
        this.targetCar = this.makeTaken({ x, z, ry }, { kind: 'sport', color: '#e8b21c', livery: 'plain' }, 'the marked car', true);
      },
      slowPlayer: (sec) => { this.slowT = sec; },
      shoveCar: (dx, dz, hard) => {
        if (!this.collidesAt(this.heroCarPos.x + dx, this.heroCarPos.y, this.heroCarPos.z + dz, 1.2)) { this.heroCarPos.x += dx; this.heroCarPos.z += dz; }
        if (hard) {
          const kmh = Math.abs(this.heroCarSpeed) * 3.8;
          if (kmh > 30 && this.impactCooldown <= 0) {
            this.pendingImpactKmh = Math.max(this.pendingImpactKmh, kmh * 0.6);
            this.impactCooldown = 1.5;
          }
          this.heroCarSpeed *= -0.15;
        } else this.heroCarSpeed *= 0.97;
      },
      night: () => WORLD_FX.uNight.value,
      quiet: () => this.guns.ammo.quiet(),
      armed: () => !!this.guns.gun && !this.isDriving,
      say: (who, text) => { this.chatterOut = { who, text }; },
      shake: (k) => this.addShake(k),
      wallAt: (o, d, max) => this.clearView(o, o.x + d.x * max, o.y + d.y * max, o.z + d.z * max, 0, 0.05) * max,
      crowdRay: (o, d, min, max) => {
        const flat = d.x * d.x + d.z * d.z || 1e-6;
        let best: { t: number; x: number; z: number } | null = null;
        const test = (x: number, z: number): void => {
          const t = ((x - o.x) * d.x + (z - o.z) * d.z) / flat;
          if (t < min || t > max || (best && t > best.t)) return;
          const y = o.y + d.y * t;
          if (y > 0.1 && y < 2 && Math.hypot(o.x + d.x * t - x, o.z + d.z * t - z) < 0.36) best = { t, x, z };
        };
        this.street.eachPerson(test);
        for (const w of this.walkers) if (!w.away) test(w.pos.x, w.pos.z);
        return best;
      },
    });
    const ch = this.crime.host;
    this.hunters = new Hunters({
      crime: this.crime, scene: this.scene, player: ch.player, camera: ch.camera, blocked: ch.blocked, lineClear: ch.lineClear, ground: ch.ground,
      car: () => { const g = this.createSculptedCar('#0b0c0f', false, false); (g.userData.car as CarRig).driver.visible = true; g.visible = false; return g; },
    });
    this.beat = new Beat({
      scene: this.scene,
      player: () => { const v = this.isDriving ? this.heroCarPos : this.playerPos; return { x: v.x, y: v.y, z: v.z, yaw: this.isDriving ? this.heroCarYaw : this.playerYaw, driving: this.isDriving, speed: this.isDriving ? this.heroCarSpeed : 0, indoors: !!this.interiorId }; },
      police: () => this.makePoliceModel(),
      car: (n) => { const g = this.createSculptedCar(['#a33b2e', '#e8edf2', '#2f5d8a', '#2b2f36', '#c9a23a'][Math.abs(n) % 5], false, n % 3 === 0); this.setPlate(g, plateOf(Math.abs(n) % 128)); (g.userData.car as CarRig).driver.visible = true; return g; },
      ground: (x, z) => this.standY(x, z),
      gait: (h, sw) => this.applyGait(h.leftArm, h.rightArm, h.leftLeg, h.rightLeg, sw),
      blocked: (x, z, r) => { const y = this.solids.floorAt(x, z, 0.1); return y === null || this.collidesAt(x, Math.max(0.1, y), z, r); },
      sight: (ax, az, bx, bz) => this.clearView(new THREE.Vector3(ax, 1.4, az), bx, 1.4, bz, 0.05) >= 1,
      behind: (x, z) => { this.camera.getWorldDirection(look); return (x - this.camera.position.x) * look.x + (z - this.camera.position.z) * look.z < 0 || this.clearView(this.camera.position, x, 1.5, z, 0.05) < 1; },
      inWay: (x, z) => !!this.traffic.near(x, z, 2.6) || this.cars.some((k) => k.y < 1 && Math.hypot(k.posX - x, (k.z ?? k.fixedZ) - z) < 2.8 + (k.half ?? 0)) || (Math.hypot(this.heroCarPos.x - x, this.heroCarPos.z - z) < 2.8),
      clock: () => this.traffic.clock(),
      clear: (x, z, r) => this.street.clearSpots(x, z, r),
      say: (who, text) => { this.chatterOut = { who, text }; },
      wanted: () => this.crime.wanted.stars,
      armed: () => !!this.guns.gun && !this.isDriving,
      hot: () => this.isDriving && !this.cur.own && this.crime.trail.hot(`car${this.cur.id}`),
      wreck: () => this.isDriving && this.carHealthPct < 34,
    });
    this.crime.onDuty = { near: (x, z, r) => this.beat!.near(x, z, r), eyes: () => this.beat!.eyes() };
    window.addEventListener('keydown', (e) => {
      if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement || e.repeat) return;
      if (e.code === 'KeyT') this.handle();
      if (e.code === 'KeyH' && this.isDriving && !this.frozen && !this.cine && this.simTime > this.hornAt) { this.hornAt = this.simTime + 0.5; playSfx('horn'); this.street.panic(this.heroCarPos.x + Math.sin(this.heroCarYaw) * 6, this.heroCarPos.z + Math.cos(this.heroCarYaw) * 6, 5); }
      if (e.code === 'KeyK') this.throwPunch(true);
      if (e.code === 'KeyQ') { if (this.armedNow()) this.guns.press(); else this.throwPunch(); }
      if (e.code === 'KeyR' && !this.polite && !this.frozen && !this.cine) { if (this.guns.gun || this.interiorId) this.guns.reload(); else this.crime.mug(); }
      const slot = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (this.jailed) return; // they kept all of that at the gate
      if (slot === 3) this.patchUp();
      else if (slot >= 0) this.selectWeapon([null, this.slots().side, this.slots().long][slot], slot > 0);
      if (e.code === 'Digit5') this.useItem('plate');
    });
  }

  // ---------- Heists ----------
  public heist!: HeistWorld;
  /** Indoors, where a gun would only get you thrown out. On a job is different. */
  private get polite(): boolean { return !!this.interiorId && !this.heist.live; }

  private setupHeists(): void {
    this.heist = new HeistWorld({
      scene: this.scene, colliders: this.colliders, sources: this.lights.sources,
      clearSpots: (x, z, r) => this.street.clearSpots(x, z, r),
      gait: (h, sw) => this.applyGait(h.leftArm, h.rightArm, h.leftLeg, h.rightLeg, sw),
      player: () => ({ x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z, yaw: this.playerYaw }),
      key: (c) => this.keys.has(c),
      free: () => !this.frozen && !this.cine && !this.intro,
      wallAt: (o, d, max) => this.clearView(o, o.x + d.x * max, o.y + d.y * max, o.z + d.z * max, 0, 0.05) * max,
      shake: (v) => this.addShake(v), felt: (yaw, force) => this.sting(yaw, force),
      bodies: this.bodies,
    });
  }

  /** Through the door, to look round or to work. */
  public enterHeist(id: HeistId, mode: 'case' | 'job', plan: Plan | null, o: { open: boolean; night: boolean; found: NoteId[] }, inside: () => void): void {
    if (this.cine || this.isDriving || this.interiorId) return;
    const side = plan?.approach === 'quiet', at = SITES[id][side ? 'side' : 'front'], key = `heist:${id}`;
    if (!this.interiors.has(key)) {
      const { def, lights } = this.heist.room(id, this.roomSpot());
      for (const c of def.colliders) this.colliders.push(c);
      this.interiorLights.set(key, lights);
      this.interiors.set(key, def);
    }
    this.startCine({
      walkTo: new THREE.Vector3(at.x, 0.32, at.z + 1), title: heistDef(id).name, dur1: 0.9,
      camPos: new THREE.Vector3(at.x - 3.4, 2.5, at.z + 7), camLook: new THREE.Vector3(at.x, 2.1, at.z),
      mid: () => {
        this.activateInterior(key);
        const p = this.heist.begin(id, mode, plan, o.open, o.night, o.found);
        this.playerPos.set(p.x, 0.02, p.z);
        this.playerYaw = p.yaw;
        this.camYaw = p.yaw + Math.PI;
        this.camPitch = this.view.eyes ? 0.04 : 0.42;
        this.snapCam = true;
        inside();
      },
    });
  }

  /** The pavement outside police headquarters, which is also the way into court. */
  public stationDoor(): { x: number; z: number } { return { x: this.venueInfo.get('police_station')?.cx ?? 35, z: 27.4 }; }
  /** Set while it is your day in court. */
  public courtSits: () => boolean = () => false;
  /** Arrested for something small: a judge sees you before anybody locks a door. */
  public onCharged: (reason: string, stars: number) => void = () => {};
  /** Who was standing near enough to say so in court. */
  public bystanders(r: number): number[] {
    const at = this.playerPos, near = this.walkers.map((w, i) => ({ i, d: w.away ? 1e9 : Math.hypot(w.pos.x - at.x, w.pos.z - at.z) })).filter((q) => q.d < r).map((q) => 1000 + q.i);
    return [...this.street.whoAll(at.x, at.z, r), ...near];
  }

  /** From your cell into the block, with the door about to open. */
  public enterBreak(plan: Plan, inside: () => void): void {
    const key = 'heist:prison';
    if (!this.interiors.has(key)) {
      const { def, lights } = this.heist.room('prison', this.roomSpot());
      for (const c of def.colliders) this.colliders.push(c);
      this.interiorLights.set(key, lights);
      this.interiors.set(key, def);
    }
    const d = { x: GREYWATER.gate.x + 6, z: GREYWATER.gate.z };
    Object.assign(SITES.prison, { front: d, side: { x: d.x, z: d.z + 12 } });
    this.startCine({
      title: plan.approach === 'loud' ? 'NOW' : 'LIGHTS OUT', dur0: 0.9, dur1: 0.9,
      mid: () => {
        this.jailed = false;
        this.activateInterior(key);
        const p = this.heist.begin('prison', 'job', plan, false, true, []);
        this.playerPos.set(p.x, 0.02, p.z);
        this.playerYaw = p.yaw;
        this.camYaw = p.yaw + Math.PI;
        this.camPitch = this.view.eyes ? 0.04 : 0.42;
        this.snapCam = true;
        inside();
      },
    });
  }

  /** Back onto the pavement. */
  public leaveHeist(id: HeistId, by: 'front' | 'side', out: () => void): void {
    if (this.cine) return;
    if (id === 'prison') this.guns.release();
    const at = SITES[id][by];
    this.startCine({
      title: '', dur0: 0.85, dur1: 0.8,
      mid: () => {
        this.heist.end();
        this.leaveInterior(new THREE.Vector3(at.x, 0.32, at.z + 2.2), 0);
        this.playerYaw = 0;
        this.snapCam = true;
        this.placeCameraBehind();
        out();
      },
    });
  }

  /** Somebody left you a fast car. */
  public parkGetaway(x: number, z: number, name: string): void {
    if (this.isDriving && this.cur === this.taken) return;
    this.setTaken(this.makeTaken({ x, z, ry: Math.PI / 2 }, { kind: 'sport', color: '#3b1f5c', livery: 'plain' }, name));
    this.taken!.fuel = 100;
  }

  // ---------- Title screen camera ----------
  public intro = false;
  private introT = 0;

  public endIntro(): void {
    this.intro = false;
    this.snapCam = true;
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
  }

  private introCam(dt: number): void {
    this.introT += dt;
    const a = 2.46 + Math.sin(this.introT * 0.06) * 0.13;
    this.playerGroup.visible = true;
    this.playerGroup.position.copy(this.playerPos);
    this.camera.position.set(-20 + Math.cos(a) * 118, 47 + Math.sin(this.introT * 0.09) * 4, -60 + Math.sin(a) * 118);
    this.camera.lookAt(0, 24, -90);
    if (this.camera.fov !== 46) { this.camera.fov = 46; this.camera.updateProjectionMatrix(); }
  }

  /** Build shaders and the police pool behind the title screen, so nothing hitches the first time it appears. */
  public warmUp(): void {
    this.crime.prewarm();
    for (let i = 0; i < 60; i++) personReady(i);
    this.scenes.prewarm();
    if (this.usesPicture) this.renderer.setRenderTarget(this.picture!.scene3d);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
  }

  /** Draw the city as it stands. The pause menu uses this on its own, without moving time on. */
  public renderStill(): void {
    const eye = this.camera.position, hidden: THREE.Object3D[] = [], hide = (o: THREE.Object3D): void => { if (o.visible) { o.visible = false; hidden.push(o); } };
    if (!this.interiorId) {
      // Cars pack in close behind you in a chase: one with the camera inside it would fill the screen with its insides
      for (const o of this.scene.children) {
        const rig = o.userData.car as CarRig | undefined;
        if (!rig || !o.visible || o === this.scenes.bust.carGroup || (this.isDriving && o === this.heroCarGroup) || Math.abs(o.position.x - eye.x) > 9 || Math.abs(o.position.z - eye.z) > 9) continue;
        const g = rig.body.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        o.updateMatrixWorld();
        if (around(eye, o.matrixWorld, g.boundingBox!)) hide(o);
      }
      // Anybody with their nose against the lens
      if (!this.stage && !this.cine) for (const o of [...this.crime.people(), ...this.walkers.map((w) => w.group), ...this.street.closeUp()]) {
        if (Math.hypot(o.position.x - eye.x, o.position.z - eye.z) < 0.75 && eye.y > o.position.y - 0.4 && eye.y < o.position.y + 2.2) hide(o);
      }
    }
    this.draw();
    for (const o of hidden) o.visible = true;
  }

  public isSoftwareGpu(): boolean {
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const r = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) ?? '');
      return /SwiftShader|llvmpipe|Software|Basic Render/i.test(r);
    } catch {
      return false;
    }
  }

  // ---------- Guns ----------
  public guns = new Gunplay();
  public onLockChange: ((locked: boolean) => void) | null = null;
  public mouseLook = false; // setting: always capture the cursor
  public lookSpeed = 1;

  /** Filled in by the game: what is on your hip and back, how your load slows you, and what using a thing does. */
  public slots: () => { side: GunId | null; long: GunId | null } = () => ({ side: null, long: null });
  public load: () => number = () => 1;
  public onItem: (id: ItemId) => boolean = () => false;
  public takeItem: (id: ItemId) => boolean = () => false;
  public onTip: (title: string, text: string) => void = () => {};

  // ---------- The state of the roads ----------
  private works: Roadworks | null = null;
  private roadSave: (() => RoadSave) | null = null;
  private wheelIn: (number | null)[] = [null, null, null, null];
  private flapT = 0;
  private breakT = 0;
  private coneTold = -99;
  /** You are filling a hole: swing the shovel. */
  public digging = false;
  public busyJob: () => boolean = () => false;
  /** A wheel went into a hole: how hard, and whether that was the tyre. */
  public onHole: (h: Hole, kmh: number, burst: boolean, own: boolean) => void = () => {};
  public setRoads(save: () => RoadSave): void {
    this.roadSave = save;
    this.works = new Roadworks({
      scene: this.scene, sources: this.lights.sources, save, gait: (h, sw) => this.applyGait(h.leftArm, h.rightArm, h.leftLeg, h.rightLeg, sw),
      floor: (x, z) => this.solids.floorAt(x, z, 0.4) ?? 0.01,
      onCone: () => { playSfx('cone'); if (this.simTime - this.coneTold > 60) { this.coneTold = this.simTime; this.onTip('Road works', 'Somebody has to put those cones back.'); } },
      onShout: () => { if (this.simTime - this.coneTold > 12) { this.coneTold = this.simTime; this.onTip('Road crew', '“Slow down! There are people working here!”'); } },
    });
    this.traffic.sites = () => save().sites;
    this.traffic.blocks = () => [...this.left.filter((v) => !v.goes), this.taken, this.impImpounded ? null : this.ownCar].filter((v): v is Vehicle => !!v && !(this.isDriving && v === this.cur)).map((v): { x: number; z: number } => v.pos).concat(this.beat?.standing() ?? []);
  }
  public get rain(): number { return this.weatherLevel * (this.year.snowing ? 0.4 : 1); }
  public get flatTyre(): boolean { return this.isDriving && !!this.cur.flat; }
  public fixTyre(): void { this.cur.flat = false; playSfx('rack'); }

  /** Four wheels, each of which can find a hole. Checked at two points a frame, so speed cannot jump one. */
  private wheels(dt: number): void {
    const s = this.roadSave?.();
    if (!s || this.heroCarPos.y > 1) return;
    const S = Math.sin(this.heroCarYaw), C = Math.cos(this.heroCarYaw), v = Math.abs(this.heroCarSpeed);
    for (let i = 0; i < 4; i++) {
      const l = i % 2 ? 0.86 : -0.86, f = i < 2 ? 1.5 : -1.5;
      let h: Hole | null = null;
      for (const back of [0, this.heroCarSpeed * dt * 0.5]) h ??= holeUnder(s, this.heroCarPos.x + C * l + S * (f - back), this.heroCarPos.z - S * l + C * (f - back));
      if (h && this.wheelIn[i] !== h.id && v > 1.5) {
        const q = strike(h.depth, v);
        this.springs.bump(-0.25 - q.jolt * 1.15);
        this.addShake(q.jolt * 0.38);
        this.heroCarSpeed *= 1 - q.jolt * 0.07;
        playSfx('pothole');
        if (q.burst && !this.cur.flat) { this.cur.flat = true; playSfx('burst'); } else q.burst = false;
        if (i < 2 || q.burst) this.onHole(h, q.kmh, q.burst, this.cur.own);
      }
      this.wheelIn[i] = h?.id ?? null;
    }
    if (this.cur.flat && v > 2) { // running on the rim
      this.flapT -= dt * v;
      if (this.flapT <= 0) {
        this.flapT = 2.3;
        this.springs.bump(-0.12);
        if (v > 9) this.carFx.burst(new THREE.Vector3(this.heroCarPos.x - C * 0.86 + S * 1.5, this.heroCarPos.y + 0.12, this.heroCarPos.z + S * 0.86 + C * 1.5), 0.12);
      }
    }
  }

  private roadFrame(dt: number): void {
    const w = this.works;
    if (!w) return;
    w.update(dt, this.isDriving ? this.heroCarPos : this.playerPos, this.isDriving ? { pos: this.heroCarPos, yaw: this.heroCarYaw, speed: this.heroCarSpeed, half: HANDLING[this.cur.ride.kind].half } : null);
    this.breakT -= dt;
    if (this.breakT <= 0 && !this.interiorId && w.loud(this.isDriving ? this.heroCarPos : this.playerPos)) { this.breakT = 0.95; playSfx('breaker'); }
  }

  /** What is in the bag for patching yourself up, best guess first. */
  public dressing: () => ItemId | null = () => null;
  private patching: { id: ItemId; t: number; len: number } | null = null;
  /** Wrapping yourself up takes both hands and a moment. Being knocked down stops it, and nothing is used up. */
  private patchUp(): void {
    if (this.cine || this.jailed || this.frozen || this.patching || this.sprawl || this.dying || this.mantle || this.swimming) return;
    const id = this.dressing();
    if (!id || this.isDriving || this.myHealth >= 100) { if (!this.useItem('bandage')) this.useItem('medkit'); return; }
    this.guns.release(); this.guns.aiming = false;
    this.patching = { id, t: 0, len: id === 'medkit' ? 2.6 : 1.5 }; playSfx('cloth');
  }
  private patchFrame(dt: number, me: Human): void {
    const p = this.patching;
    if (!p) return;
    if (this.sprawl || this.dying || this.isDriving || this.swimming || this.tumble > 0 || !this.grounded || this.cine) { this.patching = null; return; }
    const was = p.t; p.t += dt;
    if (Math.floor(was / 0.7) !== Math.floor(p.t / 0.7) && p.t < p.len) playSfx('cloth');
    const f = Math.min(1, p.t * 6, Math.max(0, p.len - p.t) * 6), turn = p.t * 9, low = (m: THREE.Object3D, r: number): void => { const q = m.userData.lower as THREE.Object3D | undefined; if (q) q.rotation.x += (r - q.rotation.x) * f; };
    me.leftArm.rotation.x += (-0.75 - me.leftArm.rotation.x) * f; low(me.leftArm, -1.25);
    me.rightArm.rotation.x += (-0.85 + Math.sin(turn) * 0.16 - me.rightArm.rotation.x) * f; low(me.rightArm, -1.3 + Math.cos(turn) * 0.2);
    if (me.head) me.head.rotation.x += 0.42 * f;
    if (me.body) me.body.rotation.x += 0.12 * f;
    if (p.t >= p.len) { this.patching = null; this.useItem(p.id); }
  }

  /** Use something from the bag. Tyres and petrol need a car beside you. */
  public useItem(id: ItemId): boolean {
    if (this.cine || this.jailed) return false;
    if (id !== 'tyrekit' && id !== 'jerry') return this.onItem(id);
    const v = this.isDriving ? (Math.abs(this.heroCarSpeed) < 1 ? this.cur : null) : [this.taken, this.ownCar, ...this.left].find((q) => q && Math.hypot(q.pos.x - this.playerPos.x, q.pos.z - this.playerPos.z) < 5.5) ?? null;
    if (!v) { this.onTip(id === 'jerry' ? 'Jerry can' : 'Tyre repair kit', this.isDriving ? 'Stop the car first.' : 'Stand next to a car.'); return false; }
    if (id === 'tyrekit') { if (!v.flat) { this.onTip('Tyre repair kit', 'All four tyres are sound.'); return false; } if (!this.takeItem(id)) return false; v.flat = false; playSfx('rack'); return true; }
    if (v.fuel > 92) { this.onTip('Jerry can', 'The tank is full.'); return false; }
    if (!this.takeItem(id)) return false;
    v.fuel = Math.min(100, v.fuel + 50);
    playSfx('splash');
    return true;
  }
  /** Beside your own car, where the boot is. */
  public byOwnCar(): boolean { return !this.interiorId && !this.impImpounded && Math.hypot(this.ownCar.pos.x - this.playerPos.x, this.ownCar.pos.z - this.playerPos.z) < 6.8; }

  public selectWeapon(id: GunId | null, told = false): void {
    if (id && this.shackled) return;
    if (this.frozen || this.cine) return;
    if (told && !id) return;
    if (id && (this.polite || this.port.mode !== 'ashore' || this.air.flying)) return;
    if (id && this.isDriving && id === this.slots().long) { this.onTip('Too long', 'You cannot swing that around inside a car. A sidearm fits out of the window.'); return; }
    if (id && this.guns.gun?.id === id) id = null; // same key again puts it away
    this.guns.equip(id);
    if (!id && !this.mouseLook) this.unlockPointer();
    if (id) { this.lockPointer(); if (!this.interiorId) this.crime.panicNear(9); }
  }

  /** Gun out and in control. From a car, only something you can hold out of the window. */
  private armedNow(): boolean {
    return !!this.guns.gun && this.port.mode === 'ashore' && !this.air.flying && !(this.isDriving && this.guns.long) && !this.polite && !this.frozen && !this.cine && this.activeShotIdx < 0;
  }
  /** Leaning out to shoot. */
  private get driveBy(): boolean { return this.isDriving && this.armedNow(); }

  public get locked(): boolean {
    return document.pointerLockElement === this.renderer.domElement;
  }
  private lockPointer(): void {
    if (this.locked) return;
    try {
      const r = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
      r?.catch?.(() => {});
    } catch { /* not allowed here: drag to look still works */ }
  }
  public unlockPointer(): void {
    if (this.locked) document.exitPointerLock();
  }

  private get stance(): { aiming: boolean; moving: boolean; running: boolean; crouched: boolean; driving: boolean; steady: boolean } {
    const moving = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => this.keys.has(k)), shift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    return { aiming: this.guns.aiming, moving: moving && !this.isDriving, running: moving && shift && !this.guns.aiming && !this.isDriving, crouched: this.heist.crouch, driving: this.isDriving, steady: this.guns.aiming && shift && !moving && this.stamina > 0.05 };
  }
  /** Half the width of the crosshair, in pixels: exactly how far off a shot can go. */
  public crosshair(): number {
    return 3 + (Math.tan(Math.min(0.6, this.guns.spread(this.stance))) / Math.tan((this.camera.fov * Math.PI) / 360)) * window.innerHeight * 0.5;
  }

  private updateGuns(dt: number): void {
    const s = this.slots();
    this.guns.wear(this.polite || this.isDriving ? null : s.side, this.isDriving ? null : s.long);
    if (this.guns.gun && (this.polite || (this.isDriving && this.guns.long) || (s.side !== this.guns.gun.id && s.long !== this.guns.gun.id))) { this.guns.equip(null); if (!this.mouseLook) this.unlockPointer(); }
    if (!this.armedNow()) { this.guns.release(); this.guns.aiming = false; }
    this.hangOut();
    // The view drifts while you aim. Shift holds your breath, for as long as you have any
    const st = this.stance;
    if (this.guns.aiming && !this.isDriving) {
      const k = (st.steady ? 0.12 : st.crouched ? 0.5 : 1) * (1.5 - this.stamina * 0.7 + this.fright * 0.7 + Math.max(0, 50 - this.myHealth) * 0.018) * dt; // nerves and wounds show in the hands
      this.camYaw += Math.sin(this.simTime * 1.15) * 0.0062 * k; this.camPitch += Math.sin(this.simTime * 1.9 + 1) * 0.0048 * k;
      if (st.steady) this.stamina = Math.max(0, this.stamina - dt * 0.24);
    }
    // Once you stop firing, the barrel settles back most of the way
    if (this.guns.climb > 0 && !this.guns.trigger) { const back = Math.min(this.guns.climb, dt * (0.06 + this.guns.climb * 5)); this.guns.climb -= back; this.camPitch += back * 0.7; }
    if (!this.guns.update(dt)) return;
    const g = this.guns.gun!;
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    if (!this.isDriving) this.playerYaw = Math.atan2(d.x, d.z);
    const o = this.camera.position.clone(), body = this.isDriving ? this.heroCarPos : this.playerPos;
    const back = Math.max(0, (body.x - o.x) * d.x + (body.y + 1.4 - o.y) * d.y + (body.z - o.z) * d.z);
    const muzzle = new THREE.Vector3(), rig = rigOf(this.isDriving ? this.armOut! : this.guns.model!);
    rig.muzzle.getWorldPosition(muzzle);
    if (rig.sup.visible) muzzle.addScaledVector(d, 0.12);
    const mine = this.hands.on || this.leaning.on;
    if (mine) seems(muzzle, this.camera);
    const wide = this.guns.spread(st), hush = this.guns.ammo.quiet();
    for (let i = 0; i < g.pellets; i++) {
      const v = d.clone(), a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * wide; // evenly over the circle the crosshair shows
      const side = new THREE.Vector3().crossVectors(d, this.camera.up).normalize(), up = new THREE.Vector3().crossVectors(side, d);
      v.addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
      (this.heist.live ? this.heist : this.crime).shoot(o, v.normalize(), back + 0.3, g.range, g.dmg * (hush ? 0.92 : 1), muzzle, mine ? null : rig.sup.visible ? undefined : rig.muzzle, hush);
    }
    const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    if (g.id !== 'longhorn') (this.heist.live ? this.heist : this.crime).fx.eject(muzzle.clone().addScaledVector(d, g.slot === 'long' ? -0.5 : -0.13), right, body.y);
    if (this.heist.live) this.heist.gunfire(hush); else this.crime.gunfire();
    if (!hush) this.ringing = Math.max(this.ringing, Math.min(0.42, this.ringing + (this.interiorId ? 0.09 : 0.03) * (g.slot === 'long' ? 1.5 : 1))); // it dulls your ears, more so in a room
    // Up, and a little to whichever side this gun likes, more the longer you hold it
    const kick = g.kick * (1 + this.guns.heat * 0.5) * (this.guns.aiming ? 0.8 : 1) * (st.crouched ? 0.75 : 1);
    if (this.isDriving) this.drivePitch = Math.min(0.3, this.drivePitch + kick * 0.7);
    this.camPitch = Math.max(Math.min(this.camPitch, this.throughEyes ? -1.3 : -0.45), this.camPitch - kick);
    this.guns.climb += kick;
    this.camYaw += (Math.sin(this.guns.heat * 7 + g.kick * 900) * 0.45 + (Math.random() - 0.5) * 0.5) * kick;
    this.shake = Math.min(0.12, this.shake + g.kick * 1.4);
  }

  // Shooting from the driver's window
  private armOut: THREE.Group | null = null;
  private drivePitch = 0;
  private leaning = new OwnHands();
  /** From the driver's seat: the arm goes where you look. */
  private armAhead(): void {
    const a = this.armOut;
    if (!a?.visible) return;
    const c = this.camera, side = Math.min(1, c.aspect / 1.25);
    c.updateMatrixWorld();
    a.position.copy(c.localToWorld(new THREE.Vector3(0.13 * side, -0.16, -0.12 + this.guns.recoil * 0.03)));
    a.quaternion.copy(c.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)); // a camera looks down its own -z
    a.rotateX(-this.guns.recoil * 0.1);
    this.leaning.show(a, a, c);
  }
  private hangOut(): void {
    const on = this.driveBy, g = this.guns.gun;
    if (!on || !g) { this.leaning.hide(); if (this.armOut) this.armOut.visible = false; return; }
    if (this.armOut?.userData.id !== g.id) {
      this.leaning.hide();
      if (this.armOut) this.scene.remove(this.armOut);
      const arm = new THREE.Group(), gun = buildGun(g.id), care = this.guns.ammo.care(g.id);
      gun.rotation.set(0, 0, 0); gun.position.set(0, 0, 0.36);
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.3, 4, 12).rotateX(Math.PI / 2).translate(0, -0.03, 0.1), new THREE.MeshStandardMaterial({ color: '#262b36', roughness: 0.9 }));
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.047, 12, 9).scale(0.85, 1.15, 1).translate(0, -0.035, 0.35), new THREE.MeshStandardMaterial({ color: '#a5745a', roughness: 0.65 }));
      sleeve.castShadow = hand.castShadow = true;
      arm.add(sleeve, hand, gun);
      arm.userData = { id: g.id, gun: { ...rigOf(gun) } };
      rigOf(gun).sup.visible = !!care?.quiet; rigOf(gun).sight.visible = !!care?.sight; rigOf(gun).extra.visible = !!care?.long;
      this.scene.add((this.armOut = arm));
    }
    const a = this.armOut!, d = new THREE.Vector3(), y = this.heroCarYaw, side = 1.02 * (this.cur.ride.kind === 'bus' ? 1.3 : 1);
    a.visible = true;
    if (this.view.seat === 'eyes') return; // out in front of you: placed with the camera
    this.leaning.hide();
    this.camera.getWorldDirection(d);
    a.position.set(this.heroCarPos.x + Math.cos(y) * side + Math.sin(y) * 0.25, this.heroCarPos.y + (this.cur.ride.kind === 'sport' ? 1.02 : this.cur.ride.kind === 'sedan' ? 1.22 : 1.5), this.heroCarPos.z - Math.sin(y) * side + Math.cos(y) * 0.25);
    a.lookAt(a.position.clone().add(d));
    a.rotateX(-this.guns.recoil * 0.12);
  }
  private shake = 0;
  public addShake(v: number): void { this.shake = Math.min(0.5, this.shake + v); if (v > 0.045) rumble(Math.min(1, v * 2.4), 60 + v * 420); }

  // ---------- Metro, fuel, City Hall, traffic law ----------
  public services!: CityServices;
  public onRedLight: ((own: boolean, plate: string) => void) | null = null;
  private inJunction = '';

  public get fuel(): number { return this.cur.fuel; }
  public setOwnFuel(v: number): void { this.ownCar.fuel = v; }
  public get ownFuel(): number { return this.ownCar.fuel; }

  /** The pump you are parked at, if any. */
  public fuelStop(): Stop | null {
    if (!this.isDriving || Math.abs(this.heroCarSpeed) > 3) return null;
    return FUEL.find((f) => Math.abs(f.x - this.heroCarPos.x) < 8 && Math.abs(f.z - this.heroCarPos.z) < 4.6) ?? (this.out.pump(this.heroCarPos.x, this.heroCarPos.z) ? { ...FUEL[0], x: this.heroCarPos.x, z: this.heroCarPos.z } : null);
  }
  public pump(dt: number): number {
    const add = Math.min(100 - this.cur.fuel, dt * 16);
    this.cur.fuel += add;
    return add;
  }

  public metroStop(): Stop | null {
    if (this.isDriving || this.interiorId) return null;
    return METRO.find((m) => Math.hypot(m.x - this.playerPos.x, m.z - this.playerPos.z) < 4) ?? null;
  }

  public rideMetro(to: Stop): void {
    if (this.cine) return;
    this.startCine({
      title: `METRO TO ${to.name.toUpperCase()}`, dur0: 1.4, dur1: 1.0,
      mid: () => {
        this.playerPos.set(to.x - 0.6, 0.32, to.z + 2.2);
        this.playerYaw = 0;
        this.camYaw = Math.PI * 0.12;
        this.snapCam = true;
        this.placeCameraBehind();
      },
    });
  }

  public beginEnterCityHall(): void {
    const d = cityHallDoor();
    this.enterRoom('cityhall', 'cityhall', 'City Hall', '#d6b465', d.x, d.z + 0.5);
  }

  /** Cameras watch about a third of the junctions. Only your own plates lead back to you. */
  private watchLights(): void {
    if (this.heroCarSpeed < 5) { this.inJunction = ''; return; }
    const p = this.heroCarPos;
    const ix = XS.findIndex((x) => Math.abs(x - p.x) < 9), iz = ZS.findIndex((z) => Math.abs(z - p.z) < 9);
    if (ix < 0 || iz < 0 || !isJunction(XS[ix], ZS[iz])) { this.inJunction = ''; return; }
    const k = `${ix},${iz}`;
    if (k === this.inJunction) return;
    this.inJunction = k;
    const alongZ = Math.abs(Math.cos(this.heroCarYaw)) > 0.7;
    if (this.crime.wanted.stars || signal(ix, iz, alongZ, this.traffic.clock()) !== 'red') return;
    if (hasCamera(ix, iz)) this.onRedLight?.(this.cur.own, this.cur.plate ?? '');
    this.beat?.saw('light');
  }

  // ---------- The Undercroft ----------
  /** Which doors the player can see for what they are, and whether anybody would answer the first one. */
  public below: { ways: () => string[]; inside: () => boolean; knock: () => boolean } = { ways: () => [], inside: () => false, knock: () => false };
  public hide!: Hideaways;
  private viaWay = 'steel';

  private buildUndercroftDoor(): void {
    const at = undercroftDoor();
    this.street.clearSpots(at.x, at.z, 4.2);
    const g = new THREE.Group();
    const conc = new THREE.MeshStandardMaterial({ color: '#4c4a4d', roughness: 0.95 });
    const steel = new THREE.MeshStandardMaterial({ color: '#23252b', roughness: 0.4, metalness: 0.8 });
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material): THREE.Mesh => {
      const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      q.position.set(x, y, z);
      q.castShadow = q.receiveShadow = true;
      g.add(q);
      return q;
    };
    add(3.4, 3.1, 2.0, 0, 1.55, -0.3, conc);
    add(3.7, 0.22, 2.5, 0, 3.2, -0.15, steel);
    add(1.5, 2.3, 0.1, 0, 1.3, 0.72, steel);
    add(0.5, 0.12, 0.04, 0, 1.95, 0.79, new THREE.MeshBasicMaterial({ color: '#0a0a0a' }));
    add(0.07, 0.34, 0.08, 0.55, 1.25, 0.8, new THREE.MeshStandardMaterial({ color: '#8d8f94', metalness: 0.9, roughness: 0.3 }));
    this.undercroftLamp = new THREE.MeshBasicMaterial({ color: '#ff2038' });
    add(0.26, 0.26, 0.16, 0, 2.78, 0.76, this.undercroftLamp);
    g.position.set(at.x, 0.17, at.z);
    this.scene.add(g);
    this.colliders.push(new THREE.Box3(new THREE.Vector3(at.x - 1.7, 0, at.z - 1.3), new THREE.Vector3(at.x + 1.7, 3.2, at.z + 0.7)));
    this.lights.sources.push({ pos: new THREE.Vector3(at.x, 2.6, at.z + 1.8), color: new THREE.Color('#ff3048'), intensity: 16, distance: 11, decay: 1.5, night: true });
  }
  private undercroftLamp!: THREE.MeshBasicMaterial;
  public hunters!: Hunters;
  public folk!: Folk;

  /** Go down by one of the doors. You arrive at the matching gate on the other side. */
  public beginEnterUndercroft(way = 'steel'): void {
    if (this.cine || this.isDriving) return;
    const w = wayOf(way), key = 'underworld';
    this.viaWay = way;
    if (!this.venueInfo.has(key)) this.venueInfo.set(key, { kind: 'underworld', name: 'The Undercroft', accent: '#ff2d55', cx: w.x, outPos: new THREE.Vector3(w.x, 0.32, w.z + 2) });
    const inside = !!this.interiorId;
    if (way === 'steel') this.playerPos.z = Math.max(this.playerPos.z, w.z + 0.9);
    this.startCine({
      ...(inside ? {} : { walkTo: new THREE.Vector3(w.x, this.playerPos.y, w.z + 0.9), camPos: new THREE.Vector3(w.x - 2.6, 2.2, w.z + 5.4), camLook: new THREE.Vector3(w.x, 1.8, w.z - 0.8) }),
      postDir: new THREE.Vector3(0, 0, 1), title: 'DOWN',
      mid: () => this.arriveBelow(way),
    });
  }
  private arriveBelow(way: string): void {
    const g = GATES[way] ?? GATES.steel, o = this.getInterior('underworld')!.origin, side = Math.abs(g[0]) > 20 ? -Math.sign(g[0]) : 0;
    this.activateInterior('underworld', new THREE.Vector3(o.x + g[0] + side * 1.6, 0.02, o.z + g[1] + (side ? 0 : 2)));
    this.interiorVenueId = 'underworld';
    this.playerYaw = side ? (side * Math.PI) / 2 : 0;
    this.camYaw = this.playerYaw + Math.PI;
    this.placeCameraBehind();
  }
  /** The long stair: the Undercroft is only the front room. */
  public goDeeper(): void {
    if (this.cine) return;
    if (!this.venueInfo.has('downside')) this.venueInfo.set('downside', { kind: 'downside', name: 'Downside', accent: '#ffb347', cx: 0, outPos: new THREE.Vector3(wayOf('steel').x, 0.32, wayOf('steel').z + 2) });
    this.startCine({ title: 'FURTHER DOWN', dur0: 0.9, dur1: 1.3, mid: () => {
      const o = this.getInterior('downside')!.origin;
      this.activateInterior('downside', new THREE.Vector3(o.x + STAIR[0], 0.05, o.z + STAIR[1] + 3.4)); this.interiorVenueId = 'downside';
      this.playerYaw = 0; this.camYaw = Math.PI; this.placeCameraBehind();
    } });
  }
  /** And up it again. */
  public climb(): void {
    if (this.cine) return;
    this.startCine({ title: 'UP', dur0: 0.8, dur1: 1, mid: () => {
      if (!this.venueInfo.has('underworld')) this.beginBelow();
      const o = this.getInterior('underworld')!.origin;
      this.activateInterior('underworld', new THREE.Vector3(o.x + 17, 0.02, o.z + 18.6)); this.interiorVenueId = 'underworld';
      this.playerYaw = Math.PI; this.camYaw = 0; this.placeCameraBehind();
    } });
  }
  /** Out of somewhere underground, to somewhere that is not. */
  public surfaceAt(x: number, z: number, title: string, then?: () => void): void {
    if (this.cine) return;
    this.startCine({ title, dur0: 1.1, dur1: 1.2, mid: () => {
      this.leaveInterior(new THREE.Vector3(x, this.solids.floorAt(x, z, 0.6) ?? 0.32, z), 0);
      this.snapCam = true; this.placeCameraBehind(); then?.();
    } });
  }
  /** A lift with eight buttons. */
  public beginEnterNinth(): void {
    if (this.cine || this.isDriving) return;
    if (!this.venueInfo.has('ninth')) this.venueInfo.set('ninth', { kind: 'ninth', name: 'The ninth floor', accent: '#7dffb0', cx: PLATE.x, outPos: new THREE.Vector3(PLATE.x, 0.32, PLATE.z + 2) });
    this.playerPos.z = Math.max(this.playerPos.z, PLATE.z + 0.9);
    this.startCine({
      walkTo: new THREE.Vector3(PLATE.x, this.playerPos.y, PLATE.z + 0.95), camPos: new THREE.Vector3(PLATE.x - 2.6, 2.2, PLATE.z + 5.4), camLook: new THREE.Vector3(PLATE.x, 1.8, PLATE.z - 0.6),
      postDir: new THREE.Vector3(0, 0, 1), title: 'NINTH FLOOR',
      mid: () => {
        const o = this.getInterior('ninth')!.origin;
        this.activateInterior('ninth', new THREE.Vector3(o.x, 0.02, o.z - 25.6)); this.interiorVenueId = 'ninth';
        this.playerYaw = 0; this.camYaw = Math.PI; this.placeCameraBehind();
      },
    });
  }
  /** What has been built down there, and who has moved in. */
  public dressRoom(id: 'downside' | 'ninth', built: string[], gone: string[]): void {
    const d = this.interiors.get(id);
    if (!d) return;
    for (const [k, l] of Object.entries(d.extras ?? {})) for (const o of l) o.visible = built.includes(k);
    for (const n of d.npcs) { n.away = gone.includes(n.id); n.person.group.visible = !n.away; }
  }
  /** Leave by any gate you have found the other end of. */
  public leaveBy(way: string): void {
    if (this.cine) return;
    const w = wayOf(way), lion = way === 'cellar';
    this.startCine({
      title: 'UP', dur0: 0.8, dur1: 1.1,
      mid: () => {
        const z = lion ? 27.4 : w.z + 2.2, y = this.solids.floorAt(w.x, z, 0.6) ?? 0.32;
        this.leaveInterior(new THREE.Vector3(w.x, y, z), lion ? Math.PI : 0);
        this.snapCam = true;
        this.placeCameraBehind();
      },
    });
  }

  // ---------- Staged scenes: interrogation room and courtroom ----------
  private stage: { pos: THREE.Vector3; look: THREE.Vector3; seated: boolean; kind: string; o: THREE.Vector3; t: number } | null = null;
  private stageDef: InteriorDef | null = null;

  /** Fade into a set, put the player on their mark, then call back when the room is showing. */
  public enterStage(kind: 'interview' | 'court' | 'debate' | 'boardroom', title: string, then: () => void): void {
    this.cine = null;
    this.port.ashore();
    this.air.abandon();
    this.stageBack = this.interiorId ? this.outside.clone().setY(0.32) : (this.isDriving ? this.heroCarPos : this.playerPos).clone().setY(0.32);
    if (kind === 'interview' || kind === 'court') this.crime.reset(title === 'SOMEWHERE ELSE' ? 'They have you.' : 'You were arrested');
    if (this.isDriving) this.haltCar(true);
    this.guns.equip(null);
    this.unlockPointer();
    const key = `stage:${kind}`;
    if (!this.venueInfo.has(key)) this.venueInfo.set(key, { kind, name: kind === 'court' ? 'AVERON Crown Court' : kind === 'debate' ? 'AVERON Decides' : kind === 'boardroom' ? 'The Boardroom' : 'Interview Room 2', accent: '#c9a24a', cx: 35 });
    this.startCine({
      title, dur0: 1.3, dur1: 0.6,
      mid: () => {
        const d = this.getInterior(key)!;
        if (this.inOrange) { this.jailed = false; this.dress(false); } // your own clothes, for the jury
        this.activateInterior(key, kind === 'debate' ? new THREE.Vector3(d.origin.x, 0.4, d.origin.z + 4.15) : new THREE.Vector3(d.origin.x + (kind === 'court' ? -2.9 : 0), kind === 'court' ? 0.02 : -0.4, d.origin.z + (kind === 'court' ? -0.15 : -0.62)));
        this.interiorVenueId = key;
        this.playerYaw = kind === 'debate' ? Math.PI : 0;
        const asks = d.group.getObjectByName('asks'); if (asks) redress(asks, 62, false, title === 'SOMEWHERE ELSE' ? { jacket: '#4a4e55', pants: '#2f3237', suit: true } : { jacket: '#5a4c3c', pants: '#2b2723', suit: true });
        this.stageDef = d;
        this.stage = { pos: new THREE.Vector3(), look: new THREE.Vector3(), seated: kind === 'interview' || kind === 'boardroom', kind, o: d.origin.clone(), t: 0 };
        this.stageShot('wide', true);
        stopMusic();
        then();
      },
    });
  }

  /** Who sits opposite you in the boardroom, and whether it is dark outside the window. */
  public boardGuest(seat: number, clock: number): void {
    const d = this.stageDef, night = clock < 6.3 || clock > 18.6;
    d?.cast.forEach((q, i) => { q.group.visible = i === seat || i > 7; });
    for (const n of ['day', 'night']) { const v = d?.group.getObjectByName(`view:${n}`); if (v) v.visible = (n === 'night') === night; }
  }

  public stageShot(name: 'wide' | 'judge' | 'jury' | 'prosecutor' | 'you' | 'witness' | 'detective' | 'rivals' | 'audience' | 'guest' | 'table' | 'close' | 'cross' | 'gallery', cut = false): void {
    const s = this.stage;
    if (!s) return;
    const court = s.kind === 'court';
    const set: Record<string, [number, number, number, number, number, number]> = s.kind === 'boardroom'
      ? { wide: [-4.4, 2.3, -2.9, 0.5, 0.95, 1.4], guest: [-0.75, 1.3, -0.35, 0.05, 0.98, 1.95], you: [0.95, 1.35, 2.3, -0.05, 0.95, -0.6], table: [3.6, 1.7, -0.9, -0.4, 0.85, 1.1] }
      : s.kind === 'debate'
      ? { wide: [-6.5, 3.4, -6.2, 0.6, 1.5, 4], you: [0.9, 1.75, 1.2, 0, 1.28, 4.15], rivals: [6.4, 2.1, 0.2, -1.4, 1.45, 4.1], audience: [2.6, 2.6, 3, -1.4, 0.7, -3] }
      : court
      ? { wide: [-7.6, 4.0, -6.2, 1.6, 0.9, 3.2], judge: [0.6, 2.6, 3.1, 0, 1.68, 6.5], jury: [2.2, 2.4, 0.4, 8.6, 0.3, 1.4], prosecutor: [1.5, 1.8, 2.3, 2.5, 0.85, -0.1], you: [-1.7, 1.75, 2.5, -3.4, 0.7, -0.2], witness: [-4.45, 1.86, 2.35, -5.55, 1.14, 4.75], close: [-4.85, 1.82, 3.2, -5.58, 1.38, 4.75], cross: [-0.8, 2.1, -2.3, -5.0, 0.1, 4.75], gallery: [-3.3, 2.0, -0.9, -6.3, 0.2, -4.9] }
      : { wide: [-2.7, 2.6, -2.5, 0.35, 0.9, 1.0], detective: [-0.95, 1.4, -0.75, 0.02, 0.62, 1.95], you: [1.05, 1.4, 2.4, -0.02, 0.6, -0.6] };
    const v = set[name] ?? set.wide;
    s.pos.set(s.o.x + v[0], v[1], s.o.z + v[2]);
    s.look.set(s.o.x + v[3], v[4], s.o.z + v[5]);
    s.t = 0;
    if (cut) this.camera.position.copy(s.pos);
    this.stageCut = cut || this.camera.position.distanceTo(s.pos) > 0.5;
  }
  private stageCut = false;
  private stageBack: THREE.Vector3 | null = null;

  /** Whoever is giving evidence. Nobody is in the box until they are called. */
  private boxed: { h: Human; pose: 'calm' | 'point' | 'upset' | 'swear'; t: number } | null = null;
  public callWitness(who: { seed: number; kind: string } | null): void {
    const d = this.stageDef;
    if (this.boxed) { letGo(this.boxed.h); this.boxed.h.group.removeFromParent(); this.boxed = null; }
    if (!who || !d) return;
    const suit = who.kind === 'officer' ? { jacket: '#1b2a4a', pants: '#151c2c', stripe: '#c8d2e0' } : who.kind === 'detective' ? { jacket: '#5a4c3c', pants: '#2b2723', suit: true } : { jacket: ['#2b3140', '#3d2f2a', '#26352f', '#40404a'][who.seed % 4], pants: '#22242b', suit: true };
    const h = who.kind === 'eye' ? this.createPedestrian(who.seed % 60) : buildHuman(who.seed % 60, false, suit);
    h.group.position.set(-5.6, 0.2, 4.75);
    h.group.rotation.y = Math.PI - 0.5;
    d.group.add(h.group);
    this.boxed = { h, pose: 'calm', t: 0 };
  }
  public witnessPose(p: 'calm' | 'point' | 'upset' | 'swear'): void { if (this.boxed) { this.boxed.pose = p; this.boxed.t = 0; } }
  private boxCam(): void {
    const b = this.boxed;
    if (!b) return;
    b.t += this.frameDt;
    const k = this.ease(0.12), arm = (a: THREE.Object3D, x: number, z: number, low: number): void => { const e = a.userData.lower as THREE.Object3D | undefined; a.rotation.x += (x - a.rotation.x) * k; a.rotation.z += (z - a.rotation.z) * k; if (e) e.rotation.x += (low - e.rotation.x) * k; };
    const breath = Math.sin(this.simTime * 1.5) * 0.02, shake = b.pose === 'upset' ? Math.sin(this.simTime * 23) * 0.012 : 0;
    if (b.pose === 'point') arm(b.h.rightArm, -1.5, 0, -0.05); else if (b.pose === 'swear') arm(b.h.rightArm, -0.6, 0, -2.1); else arm(b.h.rightArm, -0.62 + breath + shake, 0, b.pose === 'upset' ? -1.5 : -0.75);
    arm(b.h.leftArm, -0.62 + breath - shake, 0, b.pose === 'upset' ? -1.5 : -0.75);
  }

  /** Months go by, and it is the same room. */
  public stagePass(title: string, then: () => void): void {
    if (!this.stage) return then();
    this.cine = null;
    this.startCine({ title, dur0: 1.3, dur1: 0.7, mid: () => { this.callWitness(null); this.stageShot('wide', true); then(); } });
  }

  /** Juror n stands for guilty, stays seated for not guilty. */
  public jurorVote(n: number, guilty: boolean): void {
    const q = this.stageDef?.cast[n];
    if (q) q.rightArm.rotation.x = guilty ? -2.7 : -0.45;
  }

  private stageCam(): void {
    const s = this.stage!;
    s.t += this.frameDt;
    this.boxCam();
    if (this.stageCut) { this.camera.position.copy(s.pos); this.stageCut = false; }
    // Slow push-in, like a film camera on a dolly
    const p = s.pos.clone().lerp(s.look, Math.min(0.09, s.t * 0.011));
    this.camera.position.lerp(p, this.ease(0.2));
    this.camera.lookAt(s.look);
    if (Math.abs(this.camera.fov - 44) > 0.05) { this.camera.fov += (44 - this.camera.fov) * this.ease(0.3); this.camera.updateProjectionMatrix(); }
    if (s.seated) {
      for (const l of [this.playerLL, this.playerRL]) { l.rotation.x = -1.5; const k = l.userData.lower as THREE.Object3D | undefined; if (k) k.rotation.x = 1.5; }
      for (const a of [this.playerLA, this.playerRA]) { a.rotation.x = -0.7; const e = a.userData.lower as THREE.Object3D | undefined; if (e) e.rotation.x = -0.75; }
    }
    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.rotation.y = this.playerYaw;
    this.playerGroup.visible = true;
  }

  /** Leave the set: walk free outside the police station. */
  public endStage(free: boolean, then?: () => void, title = 'FREE TO GO', to?: THREE.Vector3): void {
    this.callWitness(null);
    const back = this.stage?.kind === 'debate' || this.stage?.kind === 'boardroom' ? this.stageBack : null;
    this.stage = null;
    if (!free) return;
    this.cine = null;
    const info = this.venueInfo.get('police_station');
    this.startCine({
      title: back ? '' : title, dur0: 1.2, dur1: 1.0,
      mid: () => {
        this.leaveInterior(to ?? back ?? new THREE.Vector3(info?.cx ?? 35, 0.32, 27.0), Math.PI);
        this.placeCameraBehind();
        then?.();
      },
    });
  }

  private playerBody?: THREE.Object3D;
  private playerHead?: THREE.Object3D;
  /** Fists, blocks and blows, keeping your feet under you if you are walking. */
  private fightPose(me: Human, moving: boolean, by: { pose(h: Human, t: number): boolean; kicking: boolean } = this.crime): boolean {
    const legs = [me.leftLeg, me.rightLeg].map((l) => [l.rotation.x, (l.userData.lower as THREE.Object3D).rotation.x]);
    if (!by.pose(me, this.simTime)) return false;
    if (moving && !by.kicking) [me.leftLeg, me.rightLeg].forEach((l, i) => { l.rotation.x = legs[i][0]; (l.userData.lower as THREE.Object3D).rotation.x = legs[i][1]; });
    return true;
  }
  private hornAt = 0;
  private upFor = 0;
  /** Both hands where they can see them. Hold it for a moment near the police and that is that. */
  private handsUp(dt: number, moving: boolean): void {
    const on = this.keys.has('KeyH') && !this.frozen && !this.cine && !this.sprawl && !this.boarding.on && !this.swimming && !this.loose.busy, was = this.upFor;
    this.upFor = on ? Math.min(9, this.upFor + dt) : Math.max(0, Math.min(0.3, this.upFor) - dt);
    this.crime.calm = on && this.upFor > 0.3;
    if (this.upFor <= 0) return;
    if (was === 0) { this.loose.letFall(this.me); if (this.guns.gun) this.selectWeapon(null); }
    const k = Math.min(1, this.upFor / 0.3), e = k * k * (3 - 2 * k);
    for (const [a, s] of [[this.me.leftArm, 1], [this.me.rightArm, -1]] as const) { a.rotation.x += (-2.5 - a.rotation.x) * e; a.rotation.z += (s * 0.35 - a.rotation.z) * e; const l = a.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x += (-0.55 - l.rotation.x) * e; }
    if (on && !moving && !this.interiorId && was < 1.1 && this.upFor >= 1.1) this.crime.giveUp();
  }
  /** The car your foot has just met, if any. */
  private bootCar(): boolean {
    const p = this.playerPos, x = p.x + Math.sin(this.playerYaw) * 0.9, z = p.z + Math.cos(this.playerYaw) * 0.9;
    for (const v of [this.ownCar, this.taken, this.targetCar, ...this.left]) {
      if (!v || !v.group.visible) continue;
      const dx = x - v.pos.x, dz = z - v.pos.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw), sd = dx * c - dz * s, ah = dx * s + dz * c;
      if (Math.abs(sd) > 1.25 || Math.abs(ah) > 2.6) continue;
      const l = Math.hypot(sd, ah * 0.5) || 1;
      this.wearOf(v).hit(sd / l, (ah * 0.5) / l, 16); if (v.own) this.onWear?.(v.wear!.save());
      playSfx('thud'); this.addShake(0.05);
      return true;
    }
    if (!this.street.carContact(x, z, 0.15)) return false;
    playSfx('thud'); this.addShake(0.04);
    if (this.simTime > this.hornAt) { this.hornAt = this.simTime + 6; for (let i = 0; i < 4; i++) window.setTimeout(() => playSfx('horn'), 350 + i * 520); } // it had an alarm
    return true;
  }
  public throwPunch(kick = false): void {
    if (this.isDriving || this.boarding.on || this.sprawl || this.scenes.busy) return;
    if (this.shackled && !kick) { this.onTip('Your hands are cuffed', 'Your feet are not. Kick, or run.'); return; }
    if (this.frozen || this.cine || this.impLocked || this.activeShotIdx >= 0 || this.slowT > 0 || this.stamina < 0.06) return;
    if (this.loose.busy) return;
    if (!kick && this.loose.held) { this.playerYaw = this.camYaw + Math.PI; this.loose.hurl(); this.stamina = Math.max(0, this.stamina - 0.06); return; }
    if (kick && !this.loose.held && this.loose.boot(this.playerYaw)) { (this.inJail ?? this.crime).swing('kick'); return; }
    const jail = this.inJail;
    if (kick && !this.interiorId && !this.crime.passer(1.4)) window.setTimeout(() => this.bootCar(), 190);
    if (jail?.heat === 'held') { this.stamina = Math.max(0, this.stamina - 0.05); jail.struggle(shrugOff(this.crime.strength)); return; }
    const yaw = this.heist.live ? this.heist.punch(this.playerYaw) : jail ? jail.punch(kick) : this.crime.punch(kick);
    if (this.guns.gun && !kick) this.guns.bash();
    if (yaw === null) return;
    this.playerYaw = yaw;
    this.stamina = Math.max(0, this.stamina - 0.045);
  }

  /** Venue staff you could hold up right now. */
  public robbery(): { name: string; progress: number } | null {
    const d = this.interiorId ? this.interiors.get(this.interiorId) : null;
    if (!d || !['store', 'pub', 'restaurant', 'fastfood', 'hotel'].includes(d.kind) || (this.robCd.get(this.interiorId!) ?? 0) > this.simTime) return null;
    const near = d.npcs.some((n) => Math.hypot(this.playerPos.x - d.origin.x - n.person.group.position.x, this.playerPos.z - n.person.group.position.z) < 3.6);
    return near ? { name: d.name, progress: this.robHold } : null;
  }

  private updateRobbery(dt: number): void {
    const r = this.robbery();
    if (!r || !this.keys.has('KeyR') || this.frozen || this.cine) {
      this.robHold = Math.max(0, this.robHold - dt * 0.5);
      return;
    }
    if (this.robHold === 0) this.chatterOut = { who: 'Staff', text: 'Okay, okay! Take it easy. I am opening the till.' };
    this.robHold += dt / 4.5;
    if (this.robHold < 1) return;
    this.robHold = 0;
    this.robCd.set(this.interiorId!, this.simTime + 420);
    this.onRob?.(this.interiorId!);
    this.crime.commit('robbery', true);
  }

  public scenes!: Scenes;
  /** You are awake. Somebody is there, and they have something to say. */
  public onWake: (where: 'clinic' | 'street', why: Hurt, who?: Fighter) => void = () => {};
  /** Come round where you fell, with a stranger looking down at you. */
  public wakeOutside(who: number): void {
    if (this.stage || this.cine) return;
    this.port.ashore(); this.air.abandon();
    this.crime.reset('Out cold');
    if (this.isDriving) this.haltCar(true);
    this.startCine({ title: 'SOME TIME LATER', dur0: 1.6, dur1: 1.5, then: () => this.onWake('street', 'ill', this.finder ?? undefined), mid: () => {
      const info = this.interiorVenueId ? this.venueInfo.get(this.interiorVenueId) : null;
      if (this.interiorId) this.leaveInterior(info?.outPos ? info.outPos.clone() : new THREE.Vector3(info?.cx ?? 5, 0.32, 27), Math.PI);
      let at = { x: this.playerPos.x, z: this.playerPos.z };
      const free = (x: number, z: number): boolean => { const y = this.solids.floorAt(x, z, 0.6); return y !== null && y > 0.1 && y < 0.7 && !this.collidesAt(x, y + 0.05, z) && !this.street.carContact(x, z, 0.5); };
      out: for (let r = 0; r < 14; r += 1.2) for (let i = 0; i < 12; i++) { const x = at.x + Math.sin(i / 1.91) * r, z = at.z + Math.cos(i / 1.91) * r; if (free(x, z) && free(x, z + 1.6) && free(x + 1.2, z + 0.4)) { at = { x, z }; break out; } }
      const y = this.standY(at.x, at.z);
      this.playerPos.set(at.x, y, at.z);
      this.scenes.lie(new THREE.Vector3(at.x, y + 0.17, at.z), Math.PI); // head towards +z
      const f = this.finder = this.crime.stranger(at.x + 1.15, at.z + 0.7, who);
      f.yaw = Math.atan2(-1.15, 0.3); f.h.group.rotation.y = f.yaw;
      this.snapCam = true;
      const far = this.camera.aspect < 0.8 ? 1.55 : 1; // a phone held upright sees very little sideways
      this.jailCam = { at: new THREE.Vector3(at.x - 2.3 * far, y + 1.5 * far, at.z - 1.6 * far), look: new THREE.Vector3(at.x + 0.5, y + 0.05, at.z + 0.8) };
    } });
  }
  private finder: Fighter | null = null;
  /** Back on your feet, and the camera is yours again. */
  public getUp(done: () => void = () => {}): void { this.scenes.getUp(() => { this.jailCam = null; this.snapCam = true; this.frozen = false; done(); }); }
  /** The doctor sees you to the door. */
  public seeOut(): void {
    const d = this.interiorId ? this.interiors.get(this.interiorId) : null, n = d?.npcs.find((q) => q.id === 'doctor');
    if (!d || !n) return;
    const o = d.origin, g = n.person.group, home = g.position.clone(), yaw = g.rotation.y;
    // Indoors people stand in their room's own space; the walk is measured in the city's
    const pos = new THREE.Vector3(o.x + g.position.x, o.y + g.position.y, o.z + g.position.z);
    n.live = true;
    this.outWith = () => { g.position.set(pos.x - o.x, home.y, pos.z - o.z); };
    this.jailCam = null; this.snapCam = true; this.camYaw = Math.PI * 0.94;
    this.say('Dr. Reyes', 'This way. Slowly. No, slower than that.');
    window.setTimeout(() => { if (this.scenes.busy) this.say('Nurse Kaur', 'Drink some water! I say it to everybody. I mean it every time.'); }, 3600);
    this.scenes.lead(n.person as unknown as Human, pos, [{ x: o.x + 2.6, z: o.z + 1.4 }, { x: o.x + 0.9, z: o.z - 3.4 }, { x: d.exitPos.x + 0.9, z: d.exitPos.z + 1.1 }], { speed: 2.2 }, () => {
      this.frozen = false; this.outWith = null;
      this.beginExit();
      window.setTimeout(() => { g.position.copy(home); g.rotation.y = yaw; n.live = false; }, 2500);
    });
  }
  private outWith: (() => void) | null = null;
  /** You got out from under them. Your hands may still be behind your back. */
  public onLoose: (e: Escape, stars: number) => void = () => {};
  private beaten = false;
  /** Officers do it properly: down, cuffs, rights, car. Then whatever was going to happen happens, unless you have got away first. */
  public cuff(then: (f: Fight) => void, stars = 1, loose?: (e: Escape) => void): void {
    const got = this.crime.grabbed, down = this.beaten, at = this.isDriving ? this.heroCarPos : null;
    const ride = at ? { x: at.x, z: at.z, yaw: this.heroCarYaw } : null;
    this.crime.grabbed = null; this.beaten = false;
    if (this.interiorId || this.stage || this.cine || this.intro || this.scenes.busy || this.air.flying || this.port.mode !== 'ashore' || this.swimming) return then({ fought: false, kicks: 0 });
    if (this.isDriving) this.haltCar(true);
    this.boarding.drop();
    this.guns.equip(null); this.loose.letFall(this.me);
    this.street.panic(this.playerPos.x, this.playerPos.z, 9); // room to work, please
    for (const w of this.walkers) if (Math.hypot(w.pos.x - this.playerPos.x, w.pos.z - this.playerPos.z) < 9) w.panic = 5;
    this.playerPos.y = this.standY(this.playerPos.x, this.playerPos.z);
    this.scenes.arrest({ cops: got?.cops ?? [], car: got?.car ?? null, calm: got?.calm ?? false, slips: got?.slips ?? 0, down, stars, strength: this.crime.strength, ride }, (e) => {
      this.frozen = false;
      if (e.how === 'taken') return then(e);
      this.playerPos.y = this.standY(this.playerPos.x, this.playerPos.z); this.pace.x = this.pace.z = 0; this.slowT = 0; this.stamina = Math.max(this.stamina, 0.7); this.camYaw = this.playerYaw + Math.PI;
      loose?.(e);
      this.crime.breakLoose(stars, e.cops, e.car);
      this.onLoose(e, stars);
    }, this.nextTakedown);
    this.nextTakedown = undefined;
  }
  /** For looking at one of them in particular. */
  public nextTakedown: Takedown | undefined;
  /** Both hands behind your back, and nobody holding them. */
  public get shackled(): boolean { return this.scenes?.bust.worn === 2 && !this.scenes.bust.busy; }
  private runCuffed(dt: number, moving: boolean): void {
    const b = this.scenes.bust;
    if (!b.worn || b.busy) return;
    if (this.stage || this.jailed) { b.stop(); return; }
    if (b.wriggle(dt, { shim: this.hasShim(), near: this.crime.officers(this.playerPos.x, this.playerPos.z, 16), moving })) this.onTip('Out of the cuffs', 'They are in the gutter now, and you have your hands back.');
  }
  public hasShim: () => boolean = () => false;

  /** Taken to the clinic after being beaten down. */
  public sendToClinic(why: Hurt = 'fight'): void {
    if (this.stage || this.scenes.lying || this.dying) return;
    if (this.canFall) return this.collapse(why, () => this.toClinic(why));
    this.toClinic(why);
  }
  private get canFall(): boolean { return !this.isDriving && !this.cine && !this.intro && !this.stage && !this.swimming && !this.scenes.busy && !this.inJail && !this.boarding.on && this.port.mode === 'ashore' && !this.air.flying && this.playerGroup.visible; }
  /** Beaten to the ground: you go down properly, and then whatever happens next. */
  public goDown(then: () => void): void {
    if (this.dying) return;
    if (!this.canFall) return then();
    this.collapse('fight', () => { this.upright(); this.beaten = true; then(); this.beaten = false; }, 2.9);
  }
  private toClinic(why: Hurt): void {
    this.crime.truce = false;
    this.port.ashore();
    this.air.abandon();
    this.cine = null;
    this.crime.reset('You were knocked out');
    if (this.isDriving) this.haltCar(true);
    const info = this.venueInfo.get('city_clinic');
    this.startCine({
      title: why === 'ill' ? 'COLLAPSED' : 'KNOCKED OUT', dur0: 1.6, dur1: 1.6,
      then: () => { if (this.scenes.lying) this.onWake('clinic', why); },
      mid: () => {
        const d = this.getInterior('city_clinic');
        if (d) { // on the examination bed, with the ceiling to look at
          const o = d.origin;
          this.activateInterior('city_clinic', new THREE.Vector3(o.x + 7.7, 0.02, o.z + 3.1));
          this.interiorVenueId = 'city_clinic';
          this.scenes.lie(new THREE.Vector3(o.x + 8.35, 0.98, o.z + 4.5), Math.PI / 2);
          this.snapCam = true;
          this.jailCam = { at: new THREE.Vector3(o.x + 9.7, 2.3, o.z + 1.4), look: new THREE.Vector3(o.x + 6.7, 0.1, o.z + 4.3) };
          return;
        }
        if (this.interiorId) this.leaveInterior(new THREE.Vector3(info?.cx ?? 15, 0.32, 27.4), Math.PI);
        this.playerPos.set(info?.cx ?? 15, 0.32, 26.5);
        this.camYaw = Math.PI;
        this.snapCam = true;
        this.placeCameraBehind();
      },
    });
  }

  // ---------- Homes + GPS ----------
  private homes!: HomesDistrict;
  private skyDome!: THREE.Mesh;
  private focusX = 0;
  private focusZ = 0;
  private megaRects: { x: number; z: number; w: number; d: number; district: string }[] = [];
  private megaUpdate: ((dt: number, px: number, pz: number) => void) | null = null;

  public getMegaRects(): { x: number; z: number; w: number; d: number; district: string }[] {
    return this.megaRects;
  }

  public getBlockAt(x: number, z: number): Cell | null {
    return cellAt(x, z);
  }

  private gpsBeacon!: Beacon;

  public setGps(t: { x: number; z: number; label: string } | null): void {
    this.gpsBeacon.set(t);
  }

  public getGps(): { x: number; z: number; label: string } | null {
    return this.gpsBeacon.target;
  }

  public setHomeInfo(currentId: string, owned: Record<string, boolean>, levels: Record<string, number>): void {
    this.homes.setUpgrades(levels);
    this.homes.setStatus(currentId, owned, levels);
  }

  public teleportPlayer(x: number, z: number): void {
    if (this.stage) return;
    this.port.ashore();
    this.air.abandon();
    if (this.interiorId) this.leaveInterior(new THREE.Vector3(x, 0.32, z), 0);
    if (this.isDriving) this.toggleDriveCar();
    this.playerPos.set(x, Math.max(this.solids.floorAt(x, z, 0.6) ?? 0.32, (z > SHORE_Z ? this.solids.hill(x, z) : null) ?? -1), z);
    this.snapCam = true;
  }

  // ---------- Job objective: beacon, ground ring, route line ----------
  private objective: { x: number; z: number; label: string } | null = null;
  private objGroup: THREE.Group | null = null;
  private objRing!: THREE.Mesh;
  private objFill!: THREE.Mesh;
  private objLine!: THREE.Line;
  private objProgress = 0;

  private buildObjective(): void {
    const g = new THREE.Group();
    const add = new THREE.MeshBasicMaterial({ color: '#38e8ff', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 60, 20, 1, true), add);
    beam.position.y = 30;
    g.add(beam);
    this.objRing = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.9, 40), new THREE.MeshBasicMaterial({ color: '#38e8ff', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.objRing.rotation.x = -Math.PI / 2;
    this.objRing.position.y = 0.45;
    g.add(this.objRing);
    this.objFill = new THREE.Mesh(new THREE.CircleGeometry(2.3, 40), new THREE.MeshBasicMaterial({ color: '#34d399', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.objFill.rotation.x = -Math.PI / 2;
    this.objFill.position.y = 0.43;
    this.objFill.scale.setScalar(0.001);
    g.add(this.objFill);
    g.visible = false;
    this.scene.add(g);
    this.objGroup = g;
    const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.objLine = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: '#38e8ff', transparent: true, opacity: 0.7, depthTest: false }));
    this.objLine.frustumCulled = false;
    this.objLine.visible = false;
    this.scene.add(this.objLine);
  }

  public setObjective(o: { x: number; z: number; label: string } | null): void {
    if (!this.objGroup) this.buildObjective();
    this.objective = o;
    this.objGroup!.visible = !!o;
    this.objLine.visible = !!o;
    if (o) this.objGroup!.position.set(o.x, 0, o.z);
  }

  public setObjectiveProgress(p: number): void {
    this.objProgress = p;
  }

  public isKeyDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** Horizontal direction the camera is looking. */
  public getViewDir(): { x: number; z: number } {
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    return { x: d.x, z: d.z };
  }

  private updateObjective(simTime: number): void {
    if (!this.objective || !this.objGroup) return;
    const s = 1 + Math.sin(simTime * 4) * 0.06;
    this.objRing.scale.setScalar(s);
    this.objFill.scale.setScalar(Math.max(0.001, this.objProgress));
    const px = this.isDriving ? this.heroCarPos.x : this.playerPos.x;
    const pz = this.isDriving ? this.heroCarPos.z : this.playerPos.z;
    const pos = this.objLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, px, 0.5, pz);
    pos.setXYZ(1, this.objective.x, 0.5, this.objective.z);
    pos.needsUpdate = true;
  }

  // ---------- Crash scene: impacts, smoke, fire, fire brigade, ambulance ----------
  private crashScene!: CrashScene;
  private pendingImpactKmh = 0;
  private impactCooldown = 0;
  private carWrecked = false;
  private carHealthPct = 100;
  public onSceneEvent: ((e: SceneEvent, kind?: string) => void) | null = null;

  /** Speed (km/h) of a collision since last call, or 0. */
  public consumeImpact(): number {
    const v = this.pendingImpactKmh;
    this.pendingImpactKmh = 0;
    return v;
  }

  public setCarHealth(pct: number): void {
    this.ownCar.hp = pct;
    if (!this.cur.own) return;
    if (pct >= 100) this.ownCar.flat = false; // straight from the garage
    this.carHealthPct = pct;
    this.carWrecked = pct <= 0;
  }

  public isCarWrecked(): boolean {
    return this.carWrecked;
  }

  /** Emergency crews arrive at the car (or at the player if on foot). */
  public startCrashScene(opts: { fire: boolean; injured: boolean }): void {
    if (!this.crashScene) return;
    const atCar = this.isDriving || this.playerPos.distanceTo(this.heroCarPos) < 25;
    const pos = (atCar ? this.heroCarPos : this.playerPos).clone();
    pos.y = this.solids.floorAt(pos.x, pos.z, pos.y) ?? pos.y;
    this.crashAt.copy(pos);
    this.crashScene.start({ pos, yaw: atCar ? this.heroCarYaw : this.playerYaw, fire: opts.fire && atCar, injured: opts.injured });
  }

  /** Still at the scene, on foot and able to talk? */
  public nearCrash(): boolean {
    const p = this.playerPos, at = this.crashAt;
    return !this.air.flying && this.port.mode === 'ashore' && !this.interiorId && Math.hypot(p.x - at.x, p.z - at.z) < 40;
  }
  private crashAt = new THREE.Vector3();

  public isCrashSceneActive(): boolean {
    return !!this.crashScene?.active;
  }

  public haltCar(forceExit = false): void {
    this.heroCarSpeed = 0;
    if (forceExit && this.isDriving) this.toggleDriveCar();
  }

  public teleportPlayerHome(): void {
    if (this.stage) return; // treated on the spot, the scene goes on
    if (this.interiorId) this.leaveInterior(new THREE.Vector3(-25, 0.32, 20.5), 0);
    if (this.isDriving) this.toggleDriveCar();
    this.playerPos.set(-25, 0.32, 20.5);
    this.playerYaw = Math.PI;
  }


  // ---------- Weather: clear / rain / storm (auto-changes, manual toggle) ----------
  private weather: 'clear' | 'rain' | 'storm' = 'clear';
  private weatherLevel = 0;
  private weatherTimer = 150;
  private rainLines!: THREE.LineSegments;
  private rainHeads!: Float32Array;
  private lightning = 0;
  private lightningTimer = 6;
  private thunderDelay = -1;

  /** What day it is, for the time of year. */
  public day = 0;
  public year!: SeasonFx;
  private buildRain(): void {
    this.year = new SeasonFx(this.scene);
    this.scenes = new Scenes({
      scene: this.scene, pos: this.playerPos,
      me: () => ({ group: this.playerGroup, leftArm: this.playerLA, rightArm: this.playerRA, leftLeg: this.playerLL, rightLeg: this.playerRL, body: this.playerBody, head: this.playerHead }) as Human,
      turn: (yaw, now) => { this.playerYaw += Math.atan2(Math.sin(yaw - this.playerYaw), Math.cos(yaw - this.playerYaw)) * (now ? 1 : 0.2); },
      gait: (h, sw) => this.applyGait(h.leftArm, h.rightArm, h.leftLeg, h.rightLeg, sw),
      ground: (x, z) => this.standY(x, z),
      blocked: (x, z, r) => { const y = this.solids.floorAt(x, z, 0.6); return y === null || this.collidesAt(x, y + 0.05, z, r) || !!this.street.carContact(x, z, r) || Math.hypot(this.heroCarPos.x - x, this.heroCarPos.z - z) < 1.4 + r * 2; },
      person: (x, z) => !!this.personContact(x, z),
      solid: (x, z, r) => { const y = this.solids.floorAt(x, z, 0.6); return y === null || this.collidesAt(x, y + 0.05, z, r); },
      sight: (a, b) => this.clearView(a, b.x, b.y, b.z, 0.12, 0),
      shake: (k) => this.addShake(k),
      hide: (on) => { this.hideMe = on; }, torch: this.torch, dusk: () => WORLD_FX.uNight.value,
      watch: (at, look) => { this.snapCam = true; this.jailCam = at && look ? { at, look } : null; },
      say: (who, text) => { this.chatterOut = { who, text }; },
      police: () => this.makePoliceModel(),
    });
    const N = 4500;
    this.rainHeads = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.rainHeads[i * 3] = (Math.random() - 0.5) * 70;
      this.rainHeads[i * 3 + 1] = Math.random() * 40 - 8;
      this.rainHeads[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    this.rainLines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#b8cfe8', transparent: true, opacity: 0, depthWrite: false }));
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
  }

  public getWeather(): 'clear' | 'rain' | 'storm' {
    return this.weather;
  }

  public setWeather(w: 'clear' | 'rain' | 'storm'): void {
    this.weather = w;
    this.weatherTimer = 100 + Math.random() * 100;
    setRainSound(w === 'clear' || this.year.snowing ? 0 : w === 'rain' ? 0.6 : 1);
  }

  public cycleWeather(): 'clear' | 'rain' | 'storm' {
    this.setWeather(this.weather === 'clear' ? 'rain' : this.weather === 'rain' ? 'storm' : 'clear');
    return this.weather;
  }

  private updateWeather(dt: number): void {
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      const r = Math.random();
      const s = seasonOf(this.day);
      this.setWeather(r < s.clear ? 'clear' : r < 1 - s.storm ? 'rain' : 'storm');
    }
    const target = this.weather === 'clear' ? 0 : this.weather === 'rain' ? 0.7 : 1;
    this.weatherLevel += (target - this.weatherLevel) * Math.min(1, dt * 0.5);
    if (Math.abs(target - this.weatherLevel) < 0.002) this.weatherLevel = target;
    const lv = this.weatherLevel;

    // Lightning + delayed thunder
    this.lightning = Math.max(0, this.lightning - dt * 3.2);
    if (this.weather === 'storm' && !this.year.snowing) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightning = 1;
        this.lightningTimer = 5 + Math.random() * 10;
        this.thunderDelay = 0.4 + Math.random() * 1.6;
      }
    }
    if (this.thunderDelay >= 0) {
      this.thunderDelay -= dt;
      if (this.thunderDelay < 0) {
        playSfx('thunder');
        this.thunderDelay = -1;
      }
    }

    if (lv > 0.003) {
      const grey = new THREE.Color('#5d6876');
      const u = this.skyMat.uniforms;
      u.uTopColor.value.lerp(grey, lv * 0.75);
      u.uMidColor.value.lerp(grey, lv * 0.8);
      u.uHorizonColor.value.lerp(new THREE.Color('#8e99a8'), lv * 0.8);
      u.uCloudAmount.value = Math.min(1, u.uCloudAmount.value + lv * 0.4);
      u.uGlow.value *= 1 - lv;
      this.sunLight.intensity *= 1 - 0.55 * lv;
      this.hemiLight.intensity = this.hemiLight.intensity * (1 - 0.2 * lv) + this.lightning * 2.5;
      const fog = this.scene.fog as THREE.FogExp2;
      fog.color.lerp(new THREE.Color('#566170'), lv * 0.7);
      fog.density += 0.0032 * lv;
    } else if (this.lightning > 0) {
      this.hemiLight.intensity += this.lightning * 2.5;
    }

    // Rain streaks follow the camera
    const rainOn = lv > 0.02 && !this.year.snowing;
    this.rainLines.visible = rainOn;
    if (rainOn) {
      (this.rainLines.material as THREE.LineBasicMaterial).opacity = 0.42 * lv;
      const pos = (this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute);
      const arr = pos.array as Float32Array;
      const speed = 28 + 10 * lv;
      const len = 0.9 + 0.5 * lv;
      const n = this.rainHeads.length / 3;
      for (let i = 0; i < n; i++) {
        let y = this.rainHeads[i * 3 + 1] - speed * dt;
        if (y < -8) y += 48;
        this.rainHeads[i * 3 + 1] = y;
        const x = this.rainHeads[i * 3];
        const z = this.rainHeads[i * 3 + 2];
        arr[i * 6] = x;
        arr[i * 6 + 1] = y;
        arr[i * 6 + 2] = z;
        arr[i * 6 + 3] = x - 0.12 * len;
        arr[i * 6 + 4] = y + len;
        arr[i * 6 + 5] = z;
      }
      pos.needsUpdate = true;
      this.rainLines.position.set(this.camera.position.x, Math.max(0, this.camera.position.y - 6), this.camera.position.z);
    }
  }

  public getWeatherGrip(): number {
    return this.year.grip(this.weatherLevel);
  }


  // ---------- Interiors, cinematic enter/exit, NPC chatter ----------
  private interiors = new Map<string, InteriorDef>();
  private interiorId: string | null = null;
  private interiorVenueId: string | null = null;
  private cine: {
    t: number;
    phase: 0 | 1;
    dur0: number;
    dur1: number;
    walkTo: THREE.Vector3 | null;
    camPos: THREE.Vector3 | null;
    camLook: THREE.Vector3 | null;
    postDir: THREE.Vector3 | null;
    mid: () => void;
    title: string;
    then?: () => void;
    doorPlayed: boolean;
    door: DoorWay | null;
    stepped: number;
  } | null = null;
  public onFade: ((alpha: number, title: string) => void) | null = null;
  private chatterOut: { who: string; text: string } | null = null;
  private jailed = false;
  private frozen = false;
  private stepTimer = 0;
  private activeStoryNpc: string | null = null;
  private activeStoryGoal: string | null = null;

  public setActiveStory(who: string | null, goal: string | null): void {
    this.activeStoryNpc = who;
    this.activeStoryGoal = goal;
    for (const d of this.interiors.values()) refreshInteriorBadges(d, who);
  }
  public getActiveStoryNpc(): string | null {
    return this.activeStoryNpc;
  }
  public getActiveStoryGoal(): string | null {
    return this.activeStoryGoal;
  }

  public frontLabel: (key: string) => string = () => 'Press E — Go in';

  private facing: { x: number; z: number; side: number } | null = null;
  private shift = 0;
  private sink = 0.5;
  /** Stays close for a moment after the words stop. */
  public linger = 0;
  /** Turn to somebody, and let the camera come round so that you can both be seen over the words. */
  /** How high the ground is here, for telling the pavement from the road. */
  public floorAt(x: number, z: number): number { return this.solids.floorAt(x, z, 0.6) ?? 0; }
  public faceTo(x: number, z: number): void { const p = this.isDriving ? this.heroCarPos : this.playerPos; if (Math.hypot(x - p.x, z - p.z) > 0.2) this.facing = { x, z, side: Math.sin(this.camYaw - Math.atan2(x - p.x, z - p.z)) > 0 ? 1 : -1 }; }
  public faceNpc(id: string): void { const it = this.interiorId ? this.getInterior(this.interiorId) : null, n = it?.npcs.find((q) => q.id === id); if (n) { const v = n.person.group.getWorldPosition(new THREE.Vector3()); this.faceTo(v.x, v.z); } }
  /** Somebody at this spot in the room we are in. */
  public faceIn(x: number, z: number): void { const it = this.interiorId ? this.getInterior(this.interiorId) : null; if (it) this.faceTo(it.origin.x + x, it.origin.z + z); }
  private talkCam(dt: number): void {
    if (this.frozen) this.linger = 0; else this.linger -= dt;
    const on = !!this.facing && (this.frozen || this.linger > 0), k = 1 - Math.exp(-dt * 5), turn = (a: number, b: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    if (this.facing && !on) this.facing = null;
    if (on && !this.isDriving) { const q = this.facing!, yaw = Math.atan2(q.x - this.playerPos.x, q.z - this.playerPos.z); this.playerYaw = turn(this.playerYaw, yaw); this.camYaw = turn(this.camYaw, yaw + Math.PI + q.side * 0.95); this.camPitch += (0.16 - this.camPitch) * k; }
    this.shift += ((on ? 1 : 0) - this.shift) * k; this.sink += ((this.frozen ? 0.27 : 0.5) - this.sink) * k;
    const w = window.innerWidth, h = window.innerHeight;
    if (this.shift > 0.004) { const z = 1 - 0.42 * this.shift, y = 0.53 - (0.53 - 0.5 + 0.5 * z) * (1 - this.shift) - this.sink * z * this.shift; this.camera.setViewOffset(w, h, ((1 - z) / 2) * w, Math.max(0, Math.min(1 - z, y)) * h, z * w, z * h); } else if (this.camera.view?.enabled) this.camera.clearViewOffset();
  }
  public setFrozen(f: boolean): void {
    this.frozen = f;
    if (f) this.unlockPointer();
  }
  public isBusy(): boolean {
    return this.cine !== null || !!this.scenes?.busy;
  }
  public setJailed(j: boolean): void {
    this.jailed = j;
    if (j && this.guns.gun) this.selectWeapon(null);
  }
  public isJailed(): boolean {
    return this.jailed;
  }
  public getInteriorInfo(): { id: string; kind: string; name: string } | null {
    const d = this.interiorId ? this.interiors.get(this.interiorId) : null;
    return d ? { id: d.id, kind: d.kind, name: d.name } : null;
  }
  /** A line of speech at the foot of the screen. */
  public say(who: string, text: string): void { this.chatterOut = { who, text }; }
  public pollChatter(): { who: string; text: string } | null {
    const c = this.chatterOut;
    this.chatterOut = null;
    return c;
  }

  /** Where the next room is built: past the prisons, clear of every hill. (Beside the city, the eastern hills came up through the fourth room you visited.) */
  private roomSpot(): THREE.Vector3 { return new THREE.Vector3(5000 + this.interiors.size * 40, 0, 0); }

  private getInterior(venueId: string): InteriorDef | null {
    let d = this.interiors.get(venueId);
    if (d) return d;
    const info = this.venueInfo.get(venueId);
    if (!info) return null;
    const sub = info.kind === 'pub' ? 'PINTS · COCKTAILS' : info.kind === 'jail' ? 'PROTECT & SERVE' : info.kind === 'debate' ? 'THE GREAT DEBATE' : info.kind === 'cityhall' ? 'OF THE PEOPLE' : 'WELCOME';
    const tex = createSignTexture(info.name.toUpperCase(), sub, '#0f172a', '#ffffff', info.accent);
    if (['prison', 'underworld', 'downside', 'ninth'].includes(info.kind)) {
      const at = new THREE.Vector3(info.kind === 'prison' ? 4200 : info.kind === 'downside' ? 3600 : info.kind === 'ninth' ? 3860 : 4400, 0, 0), mk: Parameters<typeof buildPrison>[3] = (i, wear) => (wear ? buildHuman(i, false, wear) : this.createPedestrian(i));
      d = info.kind === 'downside' ? buildDownside(venueId, info.name, at, mk) : info.kind === 'ninth' ? buildNinth(venueId, info.name, at, mk) : venueId === 'blackmere' ? buildBlackmere(venueId, info.name, at.setX(4700), mk) : info.kind === 'prison' ? buildPrison(venueId, info.name, at, mk) : buildUndercroft(venueId, info.name, at, mk);
    } else d = buildInterior(venueId, info.kind, info.name, info.accent, this.roomSpot(), (i, wear) => (wear ? buildHuman(i, false, wear) : this.createPedestrian(i)), tex, info.level ?? 0, info.tier ?? '');
    this.scene.add(d.group);
    {
      const src: LightSource[] = [];
      const found: THREE.PointLight[] = [];
      d.group.traverse((o) => { if (o instanceof THREE.PointLight) found.push(o); });
      for (const l of found) { src.push(toSource(l, false)); l.removeFromParent(); }
      this.interiorLights.set(venueId, src);
    }
    if (d.hard) { // the camera looks at these; feet use the room's own list
      for (const c of d.colliders) this.colliders.push(c);
      for (const c of d.hard) this.solids.box((c.min.x + c.max.x) / 2, (c.min.z + c.max.z) / 2, c.max.x - c.min.x, c.max.z - c.min.z, 0, c.max.y);
    }
    refreshInteriorBadges(d, this.activeStoryNpc);
    this.interiors.set(venueId, d);
    return d;
  }

  // ---------- Afloat ----------
  port!: Port;
  shady!: Shady;
  onShadyHit?: (id: string) => void;
  out!: Outlands;
  air!: Flight;
  /** Where the main story wants you next, if it is a place and not a person. */
  public storySpot: { x: number; z: number; r: number; label: string } | null = null;
  public onBoatBump: ((speed: number) => void) | null = null;
  public onFerry: ((where: 'island' | 'city') => void) | null = null;

  private putAshore(x: number, y: number, z: number): void {
    this.playerPos.set(x, y, z);
    this.playerVelY = 0;
    this.grounded = false;
    this.playerGroup.rotation.set(0, this.playerYaw, 0, 'YXZ');
    this.snapCam = true;
  }

  public playerAt(): { x: number; z: number } { return this.isDriving ? this.heroCarPos : this.playerPos; }

  public boatPrompt(): string | null {
    if (this.port.mode === 'helm') return 'Press E — Leave the helm';
    if (this.port.mode === 'ferry') return 'Press E — Skip the crossing';
    return null;
  }

  /** Get on or off your boat. */
  public useBoat(): 'on' | 'off' | null {
    if (this.port.mode === 'ashore') {
      if (!this.port.takeHelm()) return null;
      this.guns.equip(null);
      this.swimming = false; this.swimTilt = 0;
      this.camYaw = this.port.mine!.yaw + Math.PI;
      this.camPitch = 0.26;
      this.snapCam = true;
      return 'on';
    }
    const at = this.port.leave();
    if (at) this.putAshore(at.x, at.y, at.z);
    return 'off';
  }

  public takeFerry(from: 'city' | 'island'): void {
    this.guns.equip(null);
    this.port.sail(from);
    this.camYaw = from === 'city' ? Math.PI * 0.85 : 0.4;
    this.camPitch = 0.24;
    this.snapCam = true;
  }

  /** Cast a line from where you stand (null winds it in). */
  public setFishing(on: boolean): void {
    if (!on) return this.port.setCast(null);
    this.playerYaw = this.camYaw + Math.PI;
    const p = this.playerPos;
    this.port.setCast({ yaw: this.camYaw + Math.PI }, p.x, p.z);
  }

  /** At the wheel, or a passenger on the ferry: ride with the boat and look around freely. */
  private boatFrame(dt: number): void {
    const v = this.port.vessel!;
    this.playerPos.copy(this.port.stand);
    this.playerGroup.position.copy(this.port.stand);
    this.playerGroup.quaternion.copy(this.port.standQ);
    if (this.port.fishing) this.playerGroup.rotateY(this.camYaw + Math.PI - v.yaw);
    this.playerGroup.visible = true;
    this.playerYaw = v.yaw;
    this.port.poseCrew({ group: this.playerGroup, leftArm: this.playerLA, rightArm: this.playerRA, leftLeg: this.playerLL, rightLeg: this.playerRL });
    if (!this.isDragging && !this.port.fishing && Math.abs(v.v) > 2) { // drift back behind the boat
      const to = v.yaw + Math.PI + (this.port.mode === 'ferry' ? -0.5 : 0), d = Math.atan2(Math.sin(to - this.camYaw), Math.cos(to - this.camYaw));
      this.camYaw += d * Math.min(1, dt * 1.3);
    }
    const fov = 58 + this.view.wide + Math.min(14, Math.abs(v.v) * 0.5);
    this.camera.fov += (fov - this.camera.fov) * this.ease(0.08);
    this.camera.updateProjectionMatrix();
    const dist = this.port.fishing ? Math.min(8, this.port.camDist) : this.port.camDist * Math.max(0.6, Math.min(1.9, this.view.car * 1.14));
    const t = new THREE.Vector3(v.x, this.port.stand.y + 1.3, v.z).lerp(new THREE.Vector3(this.port.stand.x, this.port.stand.y + 1.3, this.port.stand.z), 0.5);
    const pitch = Math.max(0.03, this.camPitch);
    const to = new THREE.Vector3(t.x + Math.sin(this.camYaw) * Math.cos(pitch) * dist, t.y + Math.sin(pitch) * dist, t.z + Math.cos(this.camYaw) * Math.cos(pitch) * dist);
    to.lerpVectors(t, to, Math.max(0.35, this.clearView(t, to.x, to.y, to.z)));
    to.y = Math.max(0.9, to.y + this.view.height * 1.5);
    this.camera.position.lerp(to, this.snapCam ? 1 : this.ease(0.3));
    this.snapCam = false;
    this.camera.lookAt(t);
    if (this.shake > 0.001) { this.camera.rotateX((Math.random() - 0.5) * this.shake * 0.12); this.camera.rotateY((Math.random() - 0.5) * this.shake * 0.12); this.shake *= 1 - this.ease(0.14); }
  }

  /** A coach or a plane seat: fade out here, fade in there. */
  public travel(title: string, x: number, z: number, done: () => void): void {
    if (this.isDriving) this.toggleDriveCar();
    this.startCine({ title, dur0: 1.5, dur1: 1.2, mid: () => { this.teleportPlayer(x, z); this.camYaw = Math.PI; this.placeCameraBehind(); done(); } });
  }

  /** Into or out of your aeroplane. */
  public usePlane(): 'on' | 'off' | null {
    if (!this.air.flying) {
      if (!this.air.board()) return null;
      this.guns.equip(null);
      this.camYaw = this.air.mine!.f.yaw + Math.PI;
      this.camPitch = 0.2;
      this.snapCam = true;
      return 'on';
    }
    const at = this.air.leave();
    if (!at) return null;
    this.putAshore(at.x, this.solids.floorAt(at.x, at.z, 1) ?? 0.05, at.z);
    return 'off';
  }

  /** Thrown clear of a wreck, or left swimming beside it. */
  public bailOut(): void {
    const f = this.air.mine?.f, x = f?.x ?? this.playerPos.x, z = f?.z ?? this.playerPos.z;
    this.air.abandon();
    this.air.bring(null);
    this.addShake(0.9);
    this.putAshore(x, Math.max(this.solids.floorAt(x, z, 60) ?? -0.5, -0.5), z);
  }

  /** In the pilot's seat: the camera hangs behind and banks a little with you. */
  private flightFrame(dt: number): void {
    const f = this.air.mine!.f, p = this.air.spec;
    this.playerPos.set(f.x, f.y, f.z);
    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.visible = false;
    this.playerYaw = f.yaw;
    if (!this.isDragging) {
      const to = f.yaw + Math.PI, d = Math.atan2(Math.sin(to - this.camYaw), Math.cos(to - this.camYaw));
      this.camYaw += d * Math.min(1, dt * (f.ground ? 2 : 2.8));
      this.camPitch += (0.17 - f.pitch * 0.45 - this.camPitch) * Math.min(1, dt * 1.6);
    }
    this.camera.fov += (58 + this.view.wide + Math.min(16, f.v * 0.14) - this.camera.fov) * this.ease(0.08);
    this.camera.updateProjectionMatrix();
    const dist = (p.length * 1.25 + 4) * Math.max(0.6, Math.min(2.4, this.view.car * 1.14)), pitch = Math.max(-0.5, Math.min(1.3, this.camPitch));
    const t = new THREE.Vector3(f.x, f.y + p.length * 0.16, f.z);
    const to = new THREE.Vector3(t.x + Math.sin(this.camYaw) * Math.cos(pitch) * dist, t.y + Math.sin(pitch) * dist, t.z + Math.cos(this.camYaw) * Math.cos(pitch) * dist);
    to.y = Math.max(to.y + this.view.height * 1.5, (this.solids.floorAt(to.x, to.z, to.y) ?? 0) + 0.8);
    this.camera.position.copy(to);
    this.snapCam = false;
    this.camera.lookAt(t);
    this.camera.rotateZ(f.roll * 0.22);
    if (f.stalled && !f.ground) this.shake = Math.max(this.shake, 0.12);
    if (this.shake > 0.001) { this.camera.rotateX((Math.random() - 0.5) * this.shake * 0.12); this.camera.rotateY((Math.random() - 0.5) * this.shake * 0.12); this.shake *= 1 - this.ease(0.14); }
  }

  /** The player can see this: are they in the water? */
  public isSwimming(): boolean { return this.swimming; }

  private walkBounds(): { minX: number; maxX: number; minZ: number; maxZ: number } {
    const d = this.interiorId ? this.interiors.get(this.interiorId) : null;
    if (d) return this.jailed && d.cell ? d.cell : d.bounds;
    const out = this.playerPos.z < LAND_Z; // open country is wider than the city
    return { minX: out ? FAR.minX : WORLD_BOUNDS.minX, maxX: out ? FAR.maxX : WORLD_BOUNDS.maxX, minZ: FAR.minZ, maxZ: WALK_MAX_Z };
  }

  private activateInterior(venueId: string, spawn?: THREE.Vector3): void {
    this.port.ashore();
    this.air.abandon();
    const d = this.getInterior(venueId);
    if (!d) return;
    this.heist.end();
    for (const o of this.interiors.values()) o.group.visible = o === d;
    refreshInteriorBadges(d, this.activeStoryNpc);
    this.interiorId = venueId;
    this.lights.snap();
    this.playerPos.copy(spawn ?? d.spawn);
    this.playerVelY = 0;
    this.playerYaw = 0;
    this.camYaw = Math.PI;
    this.camPitch = this.view.eyes ? 0.04 : 0.28;
    setIndoors(true);
    stopMusic();
    if (d.music) startMusic(d.music);
  }

  private leaveInterior(out: THREE.Vector3, yawCam: number): void {
    this.heist.end();
    for (const o of this.interiors.values()) o.group.visible = false;
    this.interiorId = null;
    this.lights.snap();
    this.playerPos.copy(out);
    this.playerVelY = 0;
    this.camYaw = yawCam + (this.view.eyes ? Math.PI : 0); // from behind you, the camera needs the street to stand in; your own eyes want to see it
    this.camPitch = this.view.eyes ? 0.04 : 0.22;
    setIndoors(false);
    stopMusic();
  }

  private placeCameraBehind(): void {
    this.thirdPersonCam(1);
  }

  /** How far along the line from the subject to the wanted camera spot we can go before a wall gets in the way (0..1). */
  private clearView(t: THREE.Vector3, cx: number, cy: number, cz: number, pad = 0.35, floor = 0.16, lens = false): number {
    const dx = cx - t.x, dy = cy - t.y, dz = cz - t.z;
    let best = 1;
    for (const list of lens ? [this.colliders, this.overhangs] : [this.colliders]) for (const c of list) {
      if (list === this.colliders && c.max.y - c.min.y < 1.6) continue;
      let lo = 0, hi = best;
      const slab = (o: number, d: number, a: number, b: number): boolean => {
        if (Math.abs(d) < 1e-6) return o > a && o < b;
        const p = (a - o) / d, q = (b - o) / d;
        lo = Math.max(lo, Math.min(p, q));
        hi = Math.min(hi, Math.max(p, q));
        return lo <= hi;
      };
      if (slab(t.x, dx, c.min.x - pad, c.max.x + pad) && slab(t.z, dz, c.min.z - pad, c.max.z + pad) && slab(t.y, dy, c.min.y - pad, c.max.y + pad) && lo > 0.001) best = Math.min(best, lo);
    }
    return Math.max(floor, best);
  }

  /** At the wheel: behind, on the bonnet, or from the driver's seat. */
  private driveCam(pace: number): void {
    const H = HANDLING[this.cur.ride.kind], V = this.view, out = V.seat !== 'behind', viewYaw = this.chaseYaw + this.lookRound, tilt = this.driveBy ? 0 : this.lookTilt;
    this.widen((out ? 66 : 52) + V.wide + Math.min(19, pace * 0.46), 0.08);
    if (this.roadsideCam()) { this.snapCam = false; return; }
    if (out) {
      const tall = H.up - HANDLING.sedan.up, big = tall > 0.6; // a bus or a van has no bonnet: look out from just ahead of the glass
      const fwd = big ? H.half + 1.4 : V.seat === 'bonnet' ? 0.95 + tall * 1.1 : 0.15 + tall;
      const up = (V.seat === 'bonnet' ? 1.38 : 1.32) + Math.max(0, tall) * 0.42;
      const fwx = Math.sin(this.heroCarYaw), fwz = Math.cos(this.heroCarYaw), to = this.heroCarYaw + this.lookRound, p = 0.006 + (this.driveBy ? -this.drivePitch : tilt * 0.7);
      const e = this.camera.position.set(this.heroCarPos.x + fwx * fwd, this.heroCarPos.y + up, this.heroCarPos.z + fwz * fwd);
      this.camera.lookAt(e.x + Math.sin(to) * Math.cos(p) * 24, e.y - Math.sin(p) * 24, e.z + Math.cos(to) * Math.cos(p) * 24);
      if (V.seat === 'eyes' && this.driveBy) this.armAhead();
      return;
    }
    const back = H.back * V.car + Math.min(1.5, pace * 0.04) + this.sway * 0.42; // the view is left behind a little, and catches up
    const up = H.up * (1 + (V.car - 1) * (V.car < 1 ? 0.54 : 0.5)) + V.height * 1.3 + Math.sin(tilt) * back, flat = back * Math.cos(tilt);
    const to = new THREE.Vector3(this.heroCarPos.x - Math.sin(viewYaw) * flat, this.heroCarPos.y + Math.max(0.7, up), this.heroCarPos.z - Math.cos(viewYaw) * flat);
    const o = new THREE.Vector3(this.heroCarPos.x, this.heroCarPos.y + 1.6, this.heroCarPos.z);
    to.lerpVectors(o, to, Math.max(Math.min(0.4, 2.5 / back), this.clearView(o, to.x, to.y, to.z, 0.35, 0.05, true)));
    this.camera.position.lerp(to, this.ease(0.3));
    if (this.driveBy) { // looking along the gun, not at the boot
      const e = this.camera.position, p = this.drivePitch - 0.035;
      this.camera.lookAt(e.x + Math.sin(viewYaw) * Math.cos(p) * 20, e.y + Math.sin(p) * 20, e.z + Math.cos(viewYaw) * Math.cos(p) * 20);
    } else { this.drivePitch = 0; this.camera.lookAt(this.heroCarPos.x + Math.sin(viewYaw) * 1.6, this.heroCarPos.y + H.lift + Math.max(0, -tilt) * back, this.heroCarPos.z + Math.cos(viewYaw) * 1.6); }
  }

  /** On foot: over your shoulder, or out of your own eyes. */
  private footCam(): void {
    const aim = this.guns.aiming && !!this.guns.gun;
    if (!this.stage) this.widen(aim ? (this.throughEyes ? (this.guns.long ? 36 : 44) : this.guns.long ? 32 : 37) : (this.interiorId ? 58 : this.throughEyes ? 62 : 50) + (this.jailCam ? 0 : this.view.wide), 0.18);
    if (!this.throughEyes) { this.thirdPersonCam(0.18); this.playerGroup.visible = !this.hideMe && !this.tooNear; return; }
    this.playerGroup.visible = false;
    const e = this.camera.position.set(this.playerPos.x, this.playerPos.y + (this.heist.crouch ? 1.15 : 1.62), this.playerPos.z), p = this.camPitch;
    this.camera.lookAt(e.x - Math.sin(this.camYaw) * Math.cos(p) * 16, e.y - Math.sin(p) * 16, e.z - Math.cos(this.camYaw) * Math.cos(p) * 16);
    const f = this.flinch, ebb = 1 - this.ease(0.13);
    if (Math.abs(f.x) + Math.abs(f.z) > 1e-4) { this.camera.rotateX(f.x); this.camera.rotateZ(f.z); f.x *= ebb; f.z *= ebb; }
    const see = this.camera.quaternion.clone(); // hands and gun go with your head, so the sights stay true
    if (this.shake > 0.001) { this.camera.rotateX((Math.random() - 0.5) * this.shake * 0.05); this.camera.rotateY((Math.random() - 0.5) * this.shake * 0.05); this.shake *= 1 - this.ease(0.14); }
    const gun = this.guns.model;
    if (!gun || !this.holding || this.hideMe) return;
    const g = this.playerGroup;
    g.rotation.order = 'YXZ'; g.quaternion.copy(see).multiply(TURN);
    g.position.copy(e).sub(EYES.clone().applyQuaternion(g.quaternion));
    g.visible = true;
    this.hands.show(g, gun, this.camera);
    this.handsUsed = true;
  }
  private handsUsed = false;
  /** Your body goes back to how others see it the moment nobody is looking out of it. */
  private handsBack(): void { if (!this.handsUsed && this.hands.on) { this.hands.hide(); lean(this.me, 0); } this.handsUsed = false; }

  private widen(to: number, k: number): void {
    if (Math.abs(this.camera.fov - to) < 0.02) return;
    this.camera.fov += (to - this.camera.fov) * this.ease(k);
    this.camera.updateProjectionMatrix();
  }

  /** At the side of the road: from in front of the wing, with whoever is at the window in it. */
  private roadsideCam(): boolean {
    const cop = this.isDriving ? this.beat?.window() : null;
    if (!cop) return false;
    const f = this.heroCarYaw, p = this.heroCarPos, eye = new THREE.Vector3(p.x, p.y + 1.6, p.z);
    const at = new THREE.Vector3(p.x + Math.sin(f) * 4.4 + Math.cos(f) * 3.4, p.y + 1.7, p.z + Math.cos(f) * 4.4 - Math.sin(f) * 3.4);
    at.lerpVectors(eye, at, Math.max(0.5, this.clearView(eye, at.x, at.y, at.z)));
    this.camera.position.lerp(at, this.ease(0.07));
    this.camera.lookAt((cop.x + p.x) / 2, p.y + 0.55, (cop.z + p.z) / 2);
    return true;
  }
  /** Backed into a corner, the camera ends up inside your own head: leave the head out. */
  private tooNear = false;
  private thirdPersonCam(lerpF: number): void {
    this.tooNear = false;
    const inD = this.interiorId ? this.interiors.get(this.interiorId) : null;
    const want = this.view.eyes ? FOOT[0][1] : this.view.foot; // your own eyes will not do for this one: stay close
    let dist = inD ? Math.min(want, inD.hard && !this.jailed ? 7 : 5.2) : want;
    if (!this.sprawl) this.sunk *= 1 - this.ease(0.1);
    if (this.stage) return this.stageCam();
    if (this.jailCam) { this.camera.position.lerp(this.jailCam.at, this.snapCam ? 1 : this.ease(0.02)); this.camera.lookAt(this.jailCam.look); this.snapCam = false; return; }
    const job = inD?.kind === 'heist', gun = (!inD || job) && !!this.guns.gun;
    if (gun) dist = this.guns.aiming ? 1.9 : Math.min(want, 3.5);
    const lift = gun ? 1.58 : 1.5 + this.view.height;
    if (!gun && this.camPitch < 0) dist = Math.min(dist, Math.max(1.3, (lift - 0.45) / Math.sin(-this.camPitch))); // looking up: come in close, not down through the pavement
    const target = new THREE.Vector3(this.playerPos.x, this.playerPos.y + lift - this.sunk - this.dip * 0.1 + this.sigh, this.playerPos.z);
    let side = gun ? (this.guns.aiming ? 0.55 : 0.62) * (this.view.side < 0 ? -1 : 1) : this.jailed || this.port.fishing ? 0 : shoulder(this.view, dist);
    if (side) {
      const ox = Math.cos(this.camYaw) * side, oz = -Math.sin(this.camYaw) * side;
      if (!gun) side = this.clearView(target, target.x + ox * 1.4, target.y, target.z + oz * 1.4, 0.2, 0); else side = 1;
      target.x += ox * side; target.z += oz * side;
    }
    if (gun) lerpF = 0.55;
    let cx = target.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * dist;
    let cy = target.y + Math.sin(this.camPitch) * dist;
    let cz = target.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * dist;
    if (inD && !job) {
      const lim = this.jailed && inD.cell ? inD.cell : inD.bounds;
      cx = Math.max(lim.minX - 0.12, Math.min(lim.maxX + 0.12, cx));
      cz = Math.max(this.jailed && inD.cell ? lim.minZ - (inD.id === 'blackmere' ? 0.35 : 1.1) : lim.minZ - 0.1, // Blackmere's bars are further from you than the others: stay on your side of them
        Math.min(lim.maxZ + 0.12, cz));
      if (inD.id === 'greywater' && this.wingNow !== 'max') { const k = inD.origin.z + 14.5; if (this.playerPos.z < k) cz = Math.min(cz, k); }
      cy = Math.min(4.4, cy);
      if (inD.hard) { const f = this.clearView(target, cx, cy, cz, 0.12); cx = target.x + (cx - target.x) * f; cy = target.y + (cy - target.y) * f; cz = target.z + (cz - target.z) * f; }
    } else {
      const f = this.clearView(target, cx, cy, cz, 0.35, Math.min(0.16, 0.4 / dist), true); // at least so many centimetres, not so much of the way: from far off that was well inside the wall
      cx = target.x + (cx - target.x) * f;
      cy = target.y + (cy - target.y) * f;
      cz = target.z + (cz - target.z) * f;
      if (job) cy = Math.min(3.95, cy);
    }
    if (this.snapCam) lerpF = 1;
    this.snapCam = false;
    this.camera.position.lerp(new THREE.Vector3(cx, Math.max(inD ? 1.2 : 0.55, cy), cz), lerpF >= 1 ? 1 : this.ease(lerpF));
    this.camera.lookAt(target);
    this.tooNear = Math.hypot(this.camera.position.x - this.playerPos.x, this.camera.position.y - this.playerPos.y - 1.45, this.camera.position.z - this.playerPos.z) < 0.72;
    if (this.shake > 0.001) {
      this.camera.rotateX((Math.random() - 0.5) * this.shake * 0.12);
      this.camera.rotateY((Math.random() - 0.5) * this.shake * 0.12);
      this.shake *= 1 - this.ease(0.14);
    }
  }

  private startCine(opts: {
    door?: DoorWay;
    walkTo?: THREE.Vector3;
    camPos?: THREE.Vector3;
    camLook?: THREE.Vector3;
    postDir?: THREE.Vector3;
    dur0?: number;
    dur1?: number;
    title: string;
    mid: () => void;
    then?: () => void;
  }): void {
    if (this.cine) return;
    if (this.boarding.on) this.boarding.drop();
    this.activeShotIdx = -1;
    this.cine = {
      door: opts.door ?? null,
      stepped: 0,
      t: 0,
      phase: 0,
      dur0: opts.dur0 ?? (opts.walkTo ? 1.9 : 0.9),
      dur1: opts.dur1 ?? (opts.postDir ? 1.5 : 1.0),
      walkTo: opts.walkTo ?? null,
      camPos: opts.camPos ?? null,
      camLook: opts.camLook ?? null,
      postDir: opts.postDir ?? null,
      mid: opts.mid,
      then: opts.then,
      title: opts.title,
      doorPlayed: false,
    };
  }

  private wayIn = new Map<string, number>();
  /** Where the wall is at somebody's front door, by feeling for it. */
  private sill(key: string, x: number, z: number): number {
    let at = z - 0.3;
    for (let q = z + 1.2; q > z - 2.4; q -= 0.1) if (this.solids.blocked(x, q, 0.4, 0.05, 1.6, 0.4)) { at = q + 0.1; break; }
    this.wayIn.set(key, at);
    return at;
  }
  private doorLook(kind: string): { colour: string; glow: string } {
    return ({ pub: { colour: '#361c12', glow: '#ffae52' }, restaurant: { colour: '#452418', glow: '#ffd18c' }, fastfood: { colour: '#7c1d18', glow: '#ffe48c' }, store: { colour: '#14532d', glow: '#e0fff2' }, clinic: { colour: '#1e3a5f', glow: '#d8f3ff' }, hotel: { colour: '#2a1d3a', glow: '#ffdf9e' }, police: { colour: '#172554', glow: '#bfe0ff' } } as Record<string, { colour: string; glow: string }>)[kind] ?? { colour: '#3a2a20', glow: '#ffd9a0' };
  }
  /** Smooth walk-in clip: walk to the door, fade, appear inside and walk in. */
  public beginEnter(venueId: string): void {
    const info = this.venueInfo.get(venueId);
    if (!info || this.cine || this.isDriving) return;
    const cx = info.cx;
    const look = this.doorLook(info.kind);
    this.startCine({
      walkTo: new THREE.Vector3(cx, 0.32, 28.7),
      door: { big: true, x: cx, y: 0.32, z: 29.5, yaw: Math.PI, ...look, after: () => this.inside(look.colour, '#ffffff') },
      postDir: new THREE.Vector3(0, 0, 1),
      title: '',
      mid: () => {
        this.activateInterior(venueId);
        this.interiorVenueId = venueId;
        this.placeCameraBehind();
      },
    });
  }

  public beginExit(): void {
    const d = this.interiorId ? this.interiors.get(this.interiorId) : null;
    const venueId = this.interiorId;
    const info = venueId ? this.venueInfo.get(venueId) : null;
    if (!d || !info || this.cine) return;
    const took = this.loose.held; if (took?.shop === d.id) { took.shop = undefined; this.onPinched(d.id, info.kind, took.name, took.kg, d.npcs[0]?.name ?? 'Somebody'); }
    this.startCine({
      walkTo: new THREE.Vector3(d.exitPos.x, 0.02, d.exitPos.z + (d.hard ? -0.3 : 0.25)),
      door: d.hard ? undefined : { big: true, x: d.exitPos.x, y: 0, z: d.exitPos.z - 0.42, yaw: 0, ...this.doorLook(info.kind), after: () => info.outPos ? { x: info.outPos.x, y: 0.32, z: this.wayIn.get(venueId!) ?? info.outPos.z - 1.6, yaw: 0, ...this.doorLook(info.kind) } : { big: true, x: info.cx, y: 0.32, z: 29.5, yaw: Math.PI, ...this.doorLook(info.kind) } },
      postDir: new THREE.Vector3(0, 0, info.outPos ? 1 : -1),
      title: '',
      mid: () => {
        this.leaveInterior(info.outPos ? info.outPos.clone() : new THREE.Vector3(info.cx, 0.32, 27.4), info.outPos ? 0 : Math.PI);
        this.placeCameraBehind();
      },
    });
  }

  /** Walk into one of the houses or apartments. Each home is furnished to match its tier and renovation level. */
  private enterRoom(key: string, kind: string, name: string, accent: string, doorX: number, doorZ: number): void {
    if (this.cine || this.isDriving) return;
    if (!this.venueInfo.has(key)) this.venueInfo.set(key, { kind, name, accent, cx: doorX, outPos: new THREE.Vector3(doorX, 0.32, doorZ + 1.6) });
    this.startCine({
      walkTo: new THREE.Vector3(doorX, 0.32, doorZ + 0.75),
      door: { x: doorX, y: 0.32, z: this.sill(key, doorX, doorZ), yaw: 0, ...this.doorLook(kind), after: () => this.inside(this.doorLook(kind).colour, '#ffffff') },
      postDir: new THREE.Vector3(0, 0, 1),
      title: '',
      mid: () => {
        this.activateInterior(key);
        this.interiorVenueId = key;
        this.playerYaw = 0;
        this.placeCameraBehind();
      },
    });
  }

  public beginEnterHome(homeId: string, name: string, tier: string, level: number, doorX: number, doorZ: number): void {
    if (this.cine || this.isDriving) return;
    const key = `home:${homeId}:${level}`;
    if (!this.venueInfo.has(key)) {
      this.venueInfo.set(key, { kind: 'home', name, accent: '#f5b942', cx: doorX, outPos: new THREE.Vector3(doorX, 0.32, doorZ + 2.6), level, tier });
    }
    this.startCine({
      walkTo: new THREE.Vector3(doorX, 0.32, doorZ + 0.75),
      door: { x: doorX, y: 0.32, z: this.sill(key, doorX, doorZ), yaw: 0, ...this.doorLook('home'), after: () => this.inside(this.doorLook('home').colour, '#ffffff') },
      postDir: new THREE.Vector3(0, 0, 1),
      title: '',
      mid: () => {
        this.activateInterior(key);
        this.interiorVenueId = key;
        this.playerYaw = 0;
        this.placeCameraBehind();
        this.onHome();
      },
    });
  }

  /** Walking out with something that belongs to the room. */
  public onPinched: (id: string, kind: string, what: string, kg: number, who: string) => void = () => {};
  public onSlap: () => void = () => {};
  /** Is there a hand on your face? */
  public get marked(): boolean { return this.crime.blood.marked; }
  /** A front door near here for somebody to live behind. */
  public homeNear(x: number, z: number, seed: number, taken: string[]): string | null {
    const near = CITY_CELLS.filter((c) => !taken.includes(c.id)).map((c) => ({ c, d: Math.hypot(c.cx - x, c.z1 + 1 - z) })).filter((q) => q.d > 28 && q.d < 190).sort((a, b) => a.d - b.d).slice(0, 7);
    for (let i = 0; i < Math.min(3, near.length); i++) { const q = near[(i + (seed % 3)) % near.length], p = this.hide.spotFor(q.c.id, 2.2); if (p && this.solids.walk(x, z, p.x, p.z + 2.2).length) return q.c.id; }
    const busy = [...[...this.venueInfo.values()].map((v) => ({ x: v.cx, z: 28 })), ...taken.map((t) => this.hide.spotFor(t)).filter((t): t is { x: number; z: number } => !!t), ...this.hide.doors()], walls = this.hide.wallNear(x, z, busy);
    for (let i = 0, n = 0; i < walls.length && n < 4; i += 5, n++) { const p = walls[(i + (seed % 5)) % walls.length]; if (this.solids.walk(x, z, p.x, p.z + 2.2).length) return `@${p.x},${p.z}`; }
    return null;
  }
  /** Round to somebody's house. */
  public visit(seed: number, idx: number, first: string, lv: number, inside?: () => void): void {
    const p = this.hide.at(`pal:${seed}`);
    if (!p) return;
    const was = this.onHome; this.onHome = () => { this.onHome = was; inside?.(); };
    this.beginEnterHome(`pal_${seed}`, `${first}'s place`, `Guest|${first.replace(/[^\w -]/g, '')}|${idx}|${seed}`, lv, p.x, p.z - 1);
  }
  private onHome: () => void = () => {};
  /** Fade out, appear in the police cell. */
  public sendToJail(): void {
    if (this.cine) return;
    this.port.ashore();
    this.air.abandon();
    this.crime.reset('You were arrested');
    if (this.isDriving) {
      this.isDriving = false;
      this.heroCarSpeed = 0;
      this.playerGroup.visible = true;
    }
    this.startCine({ title: 'GREYWATER PRISON', dur0: 1.1, dur1: 1.6, mid: () => this.toCell(false) });
  }

  private inOrange = false;
  /** Your own clothes go in a box at the gate. */
  private dress(orange: boolean): void {
    if (orange === this.inOrange) return;
    this.inOrange = orange;
    redress(this.playerGroup, 4, true, orange ? { jacket: '#c8642a', pants: '#b85a24' } : undefined);
  }
  private wingNow: keyof typeof WINGS = 'cell';
  /** Everybody in Greywater. They are there whether or not you are. */
  public jail: JailWorld | null = null;
  public onJail: (n: JailNews, a?: Agent) => void = () => {};
  private jailSlot: Slot = 'roll';
  private jailCam: { at: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private hideMe = false;
  private ledWalk = 0;
  private get inJail(): JailWorld | null { return this.interiorId === 'greywater' ? this.jail : null; }
  private peopleJail(d: InteriorDef): void {
    if (this.jail) return;
    const o = d.origin;
    this.jail = new JailWorld(this.jailHost(d));
    this.jail.on = (n, a) => this.onJail(n, a);
    this.jail.onHurt = (dmg, by, yaw) => { if (yaw !== undefined) this.sting(yaw, 0.8); this.crime.onHurt(dmg, by); };
    this.jail.onFloor = (move, yaw) => this.flatten(move, yaw);
  }
  private jailHost(d: InteriorDef): JailHost {
    const o = d.origin;
    return {
      def: d,
      player: () => ({ x: this.playerPos.x - o.x, z: this.playerPos.z - o.z, yaw: this.playerYaw, blocking: this.crime.blocking }),
      place: (x, z, yaw, walking) => {
        this.playerPos.set(o.x + x, 0.02, o.z + z);
        this.playerYaw += Math.atan2(Math.sin(yaw - this.playerYaw), Math.cos(yaw - this.playerYaw)) * 0.2;
        if (!walking) return;
        this.ledWalk = 0.1;
        const cy = yaw + Math.PI + 0.35;
        this.camYaw += Math.atan2(Math.sin(cy - this.camYaw), Math.cos(cy - this.camYaw)) * 0.05;
      },
      gait: (h, s) => this.applyGait(h.leftArm, h.rightArm, h.leftLeg, h.rightLeg, s),
      say: (who, text) => { this.chatterOut = { who, text }; },
      shake: (k) => this.addShake(k),
      strength: () => this.crime.strength,
      hidePlayer: (h) => { this.hideMe = h; },
      watch: (at, look) => { this.snapCam = true; this.jailCam = at ? { at: new THREE.Vector3(o.x + at[0], at[1], o.z + at[2]), look: new THREE.Vector3(o.x + look![0], look![1], o.z + look![2]) } : null; },
    };
  }

  // ---------------------------------------------------------------- Blackmere
  public black: Blackmere | null = null;
  /** Which prison you belong in just now. */
  public jailSite: () => 'grey' | 'black' | 'row' = () => 'grey';
  private blackBox: keyof typeof BLACK = 'cell';
  public get inBlack(): boolean { return this.interiorId === 'blackmere'; }
  /** Somebody has you by the arm. */
  public get led(): boolean { return !!this.inJail?.leads || (this.inBlack && !!this.black?.leads); }
  /** How far away the nearest uniform is. */
  public guardGap(): number {
    if (this.inBlack && this.black) return this.black.gap();
    const j = this.inJail, o = j && this.getInterior('greywater')!.origin;
    return j && o ? Math.min(...j.guards.filter((g) => g.doing !== 'down').map((g) => Math.hypot(g.x - (this.playerPos.x - o.x), g.z - (this.playerPos.z - o.z)))) : 99;
  }
  private setBlack(k: keyof typeof BLACK): void { const d = this.getInterior('blackmere')!, b = BLACK[k]; this.blackBox = k; d.cell = { minX: d.origin.x + b.minX, maxX: d.origin.x + b.maxX, minZ: d.origin.z + b.minZ, maxZ: d.origin.z + b.maxZ }; }
  private toBlack(row: boolean): void {
    if (!this.venueInfo.has('blackmere')) this.venueInfo.set('blackmere', { kind: 'prison', name: 'Blackmere', accent: '#b8332a', cx: 0 });
    const d = this.getInterior('blackmere')!;
    this.jailed = true; this.dress(true); this.hideMe = false; this.jailCam = null;
    if (!this.black) this.black = new Blackmere(this.jailHost(d));
    this.setBlack(row ? 'row' : 'cell');
    this.activateInterior('blackmere', new THREE.Vector3(d.origin.x + (row ? 18 : -5.5), 0.02, d.origin.z + 6.6));
    this.interiorVenueId = 'blackmere';
    this.playerYaw = Math.PI; this.camYaw = 0;
    this.placeCameraBehind();
  }
  /** Once a second while you are in there. */
  private blackTime(slot: Slot): void {
    const b = this.black!, site = this.jailSite(), o = this.getInterior('blackmere')!.origin, z = this.playerPos.z - o.z, x = this.playerPos.x - o.x;
    if (this.cine || b.leads) return;
    if (site === 'grey') { b.lead([...(z > 3.4 ? [{ x: x > 14 ? 19 : -4.4, z: 4.2 }, { x: x > 14 ? 19 : -4.4, z: 1.2 }] : []), { x: -19.6, z: 0.6 }], ['On your feet. Somebody has signed a form.', 'You are going back to Greywater. I am told they have windows.', 'Try to be boring.'], () => this.startCine({ title: 'GREYWATER PRISON', dur0: 1.1, dur1: 1.6, mid: () => this.toCell(false) })); return; }
    const row = site === 'row', home = row ? 'row' : 'cell', big = row ? 'rowHall' : 'hall', hx = row ? 19 : -4.4, inCell = z > 3.6 && (row ? x > 14.6 : x > -8 && x < -3), out = outHour(slot);
    const back = (lines: string[]): void => { this.setBlack('rowHall'); b.lead([...(z > 3.4 ? [{ x: x > 14 ? 19 : -4.4, z: 1.2 }] : z < -3.4 ? [{ x: x < -8 ? -14.95 : -2.8, z: -4.4 }, { x: x < -8 ? -14.95 : -2.8, z: 0 }] : []), ...(row !== x > 14 ? [{ x: 13.8, z: 0 }] : []), { x: hx, z: 1.2 }, { x: hx, z: 5.8 }], lines, () => { this.setBlack(home); b.clang(); }); };
    if (row !== (this.blackBox === 'row' || this.blackBox === 'rowHall')) { back(row ? ['Come with me, please.', 'Over the red line. Yes. That one.'] : ['You are coming off the row.', 'I have never walked anybody this way before.']); return; }
    if (out && this.blackBox === home) { this.setBlack(big); b.clang(); this.say('The speaker', 'One hour. Walk on the yellow line.'); }
    else if (!out && this.blackBox === big) { if (inCell) { this.setBlack(home); b.clang(); } else back(['That is your hour.', 'Same again tomorrow. That is the thing about it.']); }
  }
  /** A walk to the plain door at the end. */
  public lastWalk(lines: string[], then: () => void): void {
    const o = this.getInterior('blackmere')!.origin, x = this.playerPos.x - o.x;
    this.setBlack('rowHall');
    this.black!.lead([...(x > 14 ? [{ x: 19, z: 4.2 }, { x: 19, z: 1 }] : [{ x: 13.8, z: 0 }]), { x: 20.6, z: 0 }], lines, then);
  }
  public skipLead(): void { if (this.inBlack) this.black?.skip(); else this.jail?.skip(); }
  private toCell(max: boolean): void {
    { const q = this.jailSite(); if (q !== 'grey') return this.toBlack(q === 'row'); }
    if (!this.venueInfo.has('greywater')) this.venueInfo.set('greywater', { kind: 'prison', name: 'Greywater Prison', accent: '#d8c777', cx: 0 });
    const d = this.getInterior('greywater')!;
    this.jailed = true;
    this.dress(true);
    this.peopleJail(d);
    this.jail!.calm();
    this.hideMe = false; this.jailCam = null;
    this.setWing(max ? 'max' : 'cell');
    this.activateInterior('greywater', new THREE.Vector3(d.origin.x + (max ? 23 : -26), 0.02, d.origin.z + (max ? 14 : 16.6)));
    this.interiorVenueId = 'greywater';
    this.camYaw = 0; // looking at the back wall, like everybody on their first night
    this.playerYaw = Math.PI;
    this.placeCameraBehind();
  }
  private setWing(k: keyof typeof WINGS): void {
    const d = this.getInterior('greywater');
    if (!d) return;
    const b = WINGS[k];
    this.wingNow = k;
    d.cell = { minX: d.origin.x + b.minX, maxX: d.origin.x + b.maxX, minZ: d.origin.z + b.minZ, maxZ: d.origin.z + b.maxZ };
  }
  /** The bell, once a second. Doors open and shut round you; if you belong somewhere else, somebody comes and gets you. */
  public jailTime(slot: Slot, max: boolean): void {
    const j = this.inJail;
    this.jailSlot = slot;
    if (this.jailed && this.inBlack) return this.blackTime(slot);
    if (!this.jailed || !j || this.cine || j.leads) return;
    if (this.jailSite() !== 'grey') { j.calm(); j.escort('desk', { rough: true, lines: ['Get up. You are being moved.', 'Blackmere. Maximum security. We tried, and then we stopped trying.', 'The van is outside. It has no windows either. You will like the theme.'], then: () => this.startCine({ title: 'BLACKMERE', dur0: 1.3, dur1: 1.8, mid: () => this.toBlack(this.jailSite() === 'row') }) }); return; }
    if (max !== (this.wingNow === 'max')) {
      j.calm();
      const night = slot === 'lock';
      if (max) { const g = j.escort('mx', { rough: true, lines: ['Get your things. You have no things. Get up.', 'The block. It is quieter. You will hate how quiet it is.'], then: () => { this.setWing('max'); playSfx('clang'); g.x = 21; g.z = 7.4; this.say(g.name, 'One hour of daylight. Do not spend it all at once.'); } }); }
      else j.escort(night ? 'cell' : 'wl', { lines: ['Somebody signed a form. You are going back to the wing.', 'Your shoes. They are your own shoes. Try not to cry on them.'], then: () => { this.setWing(night ? 'cell' : 'all'); playSfx('clang'); } });
      return;
    }
    if (max) return;
    const shut = slot === 'lock' && j.zone === 'cell';
    if (shut !== (this.wingNow === 'cell')) { this.setWing(shut ? 'cell' : 'all'); playSfx('clang'); }
  }
  /** Beaten senseless inside. The doctor comes twice a week, and this is not one of the days. */
  public jailKnock(): void {
    const j = this.inJail;
    if (!j) return;
    j.calm(); j.riot = 0;
    this.cine = null;
    this.startCine({ title: 'KNOCKED OUT', dur0: 1.4, dur1: 1.4, mid: () => {
      const max = this.wingNow === 'max', o = this.getInterior('greywater')!.origin;
      if (!max) this.setWing(this.jailSlot === 'lock' ? 'cell' : 'all');
      this.playerPos.set(o.x + (max ? 23 : -26), 0.02, o.z + (max ? 14 : 16.6)); this.playerYaw = Math.PI; this.camYaw = 0; this.placeCameraBehind();
    } });
  }
  /** Gone in the night. Nobody knows yet: you get to see them find out. */
  public vanish(to: { x: number; z: number } | 'below'): void {
    this.cine = null;
    this.startCine({ title: 'LATER THAT NIGHT', dur0: 1.1, dur1: 0.8, mid: () => {
      this.hideMe = true;
      if (!this.jail || this.inBlack) { this.freed(to === 'below' ? 'DOWN' : 'OUT', to); return; }
      this.jail.surprise(() => this.freed(to === 'below' ? 'DOWN' : 'OUT', to));
    } });
  }

  /** They come and find you, wherever you are, and walk you to the gate. */
  public releaseFromJail(): void {
    if (!this.interiorId && !this.cine) { this.jailed = false; this.dress(false); return; } // the van may still be on its way
    const j = this.inJail, gate = { x: GREYWATER.gate.x + 3, z: GREYWATER.gate.z };
    if (this.inBlack && this.black && !this.cine) { const x = this.playerPos.x - this.getInterior('blackmere')!.origin.x; this.jailed = false; this.setBlack('rowHall'); this.black.lead([{ x: x > 14 ? 19 : -4.4, z: 4.2 }, { x: x > 14 ? 19 : -4.4, z: 1 }, { x: -19.6, z: 0.6 }], ['You are done.', 'I know. I checked it twice as well.', 'Do not look so surprised, it makes us look bad.'], () => this.freed('RELEASED', gate)); return; }
    if (!j || this.cine) { this.freed('RELEASED', gate); return; }
    this.jailed = false;
    j.calm(); j.riot = 0;
    const by = j.folk.find((a) => a.id === 'hale' && a.doing !== 'down');
    j.escort('desk', {
      by, lines: ['There you are. On your feet, you are going home.', 'No, really. We count the days as well, you know.', 'Say goodbye to whoever you say goodbye to.', 'Mind the red door. It has never hit anybody, but it wants to.'],
      then: () => {
        j.escort('desk', { by, lines: [], then: () => {} });
        this.say('The desk', 'Sign here. And here. That is your belt. That is also your belt. Do not come back.');
        this.freed('RELEASED', gate);
      },
    });
  }
  /** Leave prison for somewhere else: over a wall, or under it. */
  public freed(title: string, to: { x: number; z: number } | 'below'): void {
    this.jailed = false;
    if (this.jail) { this.jail.calm(); this.jail.riot = 0; }
    this.cine = null;
    this.startCine({
      title, dur0: 1.1, dur1: 1.6,
      mid: () => {
        this.hideMe = false; this.jailCam = null;
        if (title === 'RELEASED' || to === 'below') this.dress(false); else this.changeSoon = 40;
        if (to === 'below') { this.beginBelow(); return; }
        this.leaveInterior(new THREE.Vector3(to.x, this.solids.floorAt(to.x, to.z, 40) ?? 0.32, to.z), -Math.PI / 2);
        this.playerYaw = Math.PI / 2;
        this.snapCam = true;
        this.placeCameraBehind();
      },
    });
  }
  /** Escaping is quicker than changing. You find something to wear in a minute or so. */
  private changeSoon = 0;
  private beginBelow(): void {
    if (!this.venueInfo.has('underworld')) { const w = wayOf('steel'); this.venueInfo.set('underworld', { kind: 'underworld', name: 'The Undercroft', accent: '#ff2d55', cx: w.x, outPos: new THREE.Vector3(w.x, 0.32, w.z + 2) }); }
    this.arriveBelow('steel');
  }

  private updateCine(dt: number): void {
    if (this.changeSoon > 0 && !this.jailed && (this.changeSoon -= dt) <= 0) this.dress(false);
    const c = this.cine;
    if (!c) return;
    c.t += dt;
    const player = this.playerPos;
    if (c.door) return this.throughDoor(dt, c);
    if (c.phase === 0) {
      if (c.walkTo) {
        const dx = c.walkTo.x - player.x;
        const dz = c.walkTo.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.15) {
          const step = Math.min(dist, 6.2 * dt);
          player.x += (dx / dist) * step;
          player.z += (dz / dist) * step;
          this.playerYaw = Math.atan2(dx, dz);
          this.animateWalk(8);
        }
        if (!c.doorPlayed && c.t > c.dur0 - 0.7) {
          c.doorPlayed = true;
          playSfx('door');
        }
      }
      if (this.sprawl) this.sprawlFrame(dt, false); // still going down
      this.playerGroup.position.copy(player);
      this.playerGroup.rotation.y = this.playerYaw;
      this.playerGroup.visible = true;
      if (c.camPos && c.camLook) {
        this.camera.position.lerp(c.camPos, 1 - Math.exp(-dt * 2.6));
        this.camera.lookAt(c.camLook);
      } else {
        this.thirdPersonCam(0.1);
      }
      const fadeStart = c.dur0 - 0.8;
      this.onFade?.(Math.max(0, Math.min(1, (c.t - fadeStart) / 0.8)), c.title);
      if (c.t >= c.dur0) {
        this.upright();
        c.mid();
        c.phase = 1;
        c.t = 0;
      }
    } else {
      if (c.postDir) {
        const step = 2.7 * dt;
        const wb = this.walkBounds();
        const nx = Math.max(wb.minX, Math.min(wb.maxX, player.x + c.postDir.x * step));
        const nz = Math.max(wb.minZ, Math.min(wb.maxZ, player.z + c.postDir.z * step));
        if (!this.collidesAt(nx, player.y, nz)) {
          player.x = nx;
          player.z = nz;
        }
        this.playerYaw = Math.atan2(c.postDir.x, c.postDir.z);
        this.animateWalk(7);
      }
      this.playerGroup.position.copy(player);
      this.playerGroup.rotation.y = this.playerYaw;
      this.thirdPersonCam(0.2);
      const a = 1 - c.t / Math.min(c.dur1, 1.1);
      this.onFade?.(Math.max(0, a), c.title);
      if (c.t >= c.dur1) {
        this.cine = null;
        this.onFade?.(0, '');
        c.then?.();
      }
    }
  }

  /** Through a real door: up to it, a hand out, in, and it swings shut behind you. Nothing else stops for it. */
  private throughDoor(dt: number, c: NonNullable<CityWorld['cine']>): void {
    const p = this.playerPos, d = c.door!, rush = this.rushing, me = this.me;
    const walk = (dx: number, dz: number, v: number): void => { p.x += dx * v * dt; p.z += dz * v * dt; this.playerYaw += Math.atan2(Math.sin(Math.atan2(dx, dz) - this.playerYaw), Math.cos(Math.atan2(dx, dz) - this.playerYaw)) * this.ease(0.3); this.animateWalk(rush ? 12.5 : 8.5); };
    unwind(me);
    if (c.phase === 0) {
      const w = c.walkTo!, dx = w.x - p.x, dz = w.z - p.z, l = Math.hypot(dx, dz), v = rush ? 8.6 : 4.4;
      if (!this.leaf.root.visible) this.leaf.at(d.x, d.y, d.z, d.yaw, d.colour, d.glow, false, d.big);
      if (l < (rush ? 3 : 1.7) && !c.doorPlayed) { c.doorPlayed = true; this.leaf.want = 1.45; this.leaf.speed = rush ? 8 : 3.6; playSfx('door'); if (rush) this.addShake(0.05); }
      if (l > 0.12 && c.t < 3 && !c.stepped) { walk(dx / l, dz / l, Math.min(v, l / dt)); }
      else { c.stepped += dt; walk(-Math.sin(d.yaw), -Math.cos(d.yaw), v * 0.55); }
      if (c.doorPlayed) { // a hand out, or a shoulder
        const k = Math.min(1, this.leaf.angle / 0.5) * (1 - Math.min(1, c.stepped * 4)), a = this.playerRA, e = a.userData.lower as THREE.Object3D | undefined;
        a.rotation.x += (-1.35 - a.rotation.x) * k; a.rotation.z += (-0.2 - a.rotation.z) * k; if (e) e.rotation.x += (-0.25 - e.rotation.x) * k;
        if (rush && this.playerBody) { this.playerBody.rotation.y = 0.5 * k; this.playerBody.rotation.x = 0.2 * k; }
      }
      const out = rush ? 0.16 : 0.26;
      this.onFade?.(Math.min(1, c.stepped / out), '');
      if (c.stepped >= out) { c.mid(); c.phase = 1; c.t = 0; if (c.postDir) this.playerYaw = Math.atan2(c.postDir.x, c.postDir.z); if (d.after) { const q = d.after(); if (q) { this.leaf.at(q.x, q.y, q.z, q.yaw, q.colour, q.glow, true, q.big); this.leaf.want = 0; this.leaf.speed = rush ? 5 : 2.6; } else this.leaf.hide(); } }
    } else {
      const dur = rush ? 0.3 : 0.48;
      if (c.postDir) { const wb = this.walkBounds(), v = rush ? 7 : 3.4, nx = Math.max(wb.minX, Math.min(wb.maxX, p.x + c.postDir.x * v * dt)), nz = Math.max(wb.minZ, Math.min(wb.maxZ, p.z + c.postDir.z * v * dt)); if (!this.collidesAt(nx, p.y, nz)) { p.x = nx; p.z = nz; } this.animateWalk(rush ? 12.5 : 8.5); }
      this.onFade?.(Math.max(0, 1 - c.t / 0.3), '');
      if (c.t >= dur) { this.cine = null; this.onFade?.(0, ''); c.then?.(); }
    }
    this.playerGroup.position.copy(p); this.playerGroup.rotation.set(0, this.playerYaw, 0, 'YXZ'); this.playerGroup.visible = true;
    this.thirdPersonCam(c.phase === 1 && c.t < 0.05 ? 1 : 0.16);
  }
  /** The doorway as you see it from inside this room. */
  private inside(colour: string, glow: string): Leafing | null {
    const d = this.interiorId ? this.interiors.get(this.interiorId) : null;
    if (!d || d.hard) return null;
    return { big: true, x: d.exitPos.x, y: 0, z: d.exitPos.z - 0.42, yaw: 0, colour, glow };
  }

  /** Natural gait: hip/shoulder swing plus knee and elbow bend. swing is -0.55..0.55 radians. */
  private applyGait(la: THREE.Object3D, ra: THREE.Object3D, ll: THREE.Object3D, rl: THREE.Object3D, swing: number): void {
    const set = (m: THREE.Object3D, rot: number, bendFn: (r: number) => number): void => {
      m.rotation.x = rot;
      const low = m.userData.lower as THREE.Object3D | undefined;
      if (low) low.rotation.x = bendFn(rot);
    };
    const knee = (r: number): number => Math.max(0, -r) * 1.7 + 0.05;
    const elbow = (r: number): number => -0.25 - Math.max(0, r) * 0.9;
    set(la, swing, elbow);
    set(ra, -swing, elbow);
    la.rotation.z = 0; fist(la, 0); fist(ra, 0);
    set(ll, -swing, knee);
    set(rl, swing, knee);
  }

  private animateWalk(freq: number): void {
    const swing = Math.sin(this.simTime * freq) * 0.55;
    this.applyGait(this.playerLA, this.playerRA, this.playerLL, this.playerRL, swing);
    this.stepTimer -= 0.016;
    if (this.stepTimer <= 0) {
      playSfx('step');
      this.stepTimer = 0.36;
    }
  }

  private updateInterior(dt: number): void {
    const d = this.interiorId ? this.interiors.get(this.interiorId) : null;
    if (!d) return;
    refreshInteriorBadges(d, this.activeStoryNpc);
    d.tick?.(Math.min(dt, 0.05), this.simTime, this.hourNow);
    if (d.id === 'blackmere') this.black?.update(Math.min(dt, 0.05), { cell: this.blackBox === 'hall' || this.blackBox === 'rowHall' || !this.jailed, row: this.blackBox === 'rowHall' });
    if (d.id === 'greywater') this.jail?.update(Math.min(dt, 0.05), this.jailSlot, this.wingNow === 'cell' || !!this.cine || !this.jailed, this.wingNow === 'max');
    for (const n of d.npcs) {
      if (n.live) continue;
      const p = n.person;
      const t = this.simTime + n.phase;
      if (n.anim === 'bartender') {
        p.rightArm.rotation.x = -0.9 + Math.sin(t * 3.2) * 0.5;
        p.leftArm.rotation.x = -0.3 + Math.sin(t * 1.6) * 0.15;
      } else if (n.anim === 'sway') {
        p.group.rotation.z = Math.sin(t * 1.3) * 0.04;
        p.rightArm.rotation.x = Math.sin(t * 1.1) * 0.25;
      } else if (n.anim === 'play') {
        p.rightArm.rotation.x = -0.7 + Math.sin(t * 2.0) * 0.3;
        p.leftArm.rotation.x = -0.5;
      } else {
        p.leftArm.rotation.x = Math.sin(t * 0.8) * 0.06;
        p.rightArm.rotation.x = -Math.sin(t * 0.8) * 0.06;
      }
      // Life: breathing, relaxed elbows, weight shift, and hand gestures when the player is close
      p.group.scale.y = (p.group.userData.baseY ??= p.group.scale.y) * (1 + Math.sin(t * 1.9) * 0.008);
      const dx = this.playerPos.x - (d.origin.x + p.group.position.x);
      const dz = this.playerPos.z - (d.origin.z + p.group.position.z);
      const dist = Math.hypot(dx, dz);
      const near = n.anim !== 'play' && n.anim !== 'bartender' && dist < 4.5;
      const lowerR = p.rightArm.userData.lower as THREE.Object3D | undefined;
      const lowerL = p.leftArm.userData.lower as THREE.Object3D | undefined;
      if (near) {
        p.rightArm.rotation.x = -0.5 + Math.sin(t * 2.6) * 0.22;
        if (lowerR) lowerR.rotation.x = -1.0 + Math.sin(t * 3.3) * 0.35;
        if (lowerL) lowerL.rotation.x = -0.35;
      } else {
        if (lowerR) lowerR.rotation.x = -0.25 + Math.sin(t * 0.9) * 0.05;
        if (lowerL) lowerL.rotation.x = -0.25;
      }
      for (const leg of [p.leftLeg, p.rightLeg]) {
        const kn = leg.userData.lower as THREE.Object3D | undefined;
        if (kn) kn.rotation.x = 0.04;
      }
      if (n.anim !== 'play' && dist < 5.5) {
        const want = Math.atan2(dx, dz);
        let diff = want - p.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        p.group.rotation.y += diff * Math.min(1, dt * 3);
      }
      n.chatterAt -= dt;
      if (n.chatterAt <= 0) {
        n.chatterAt = 7 + Math.random() * 9;
        if (dist < 7 && n.chatter.length && !this.chatterOut) {
          this.chatterOut = { who: n.name, text: n.chatter[Math.floor(Math.random() * n.chatter.length)] };
          if (d.kind === 'pub' || d.kind === 'restaurant') playMurmur();
        }
      }
    }
  }

  private interiorPrompt(): WorldPrompt | null {
    const d = this.interiorId ? this.interiors.get(this.interiorId) : null;
    if (!d) return null;
    if (d.kind === 'heist') { const p = this.heist.prompt(); return p && { id: 'heist', ...p }; }
    if (this.inBlack && this.black) {
      if (this.black.leads) return this.cine ? null : { id: 'jail', label: 'Press E — Skip ahead', target: 'skip' };
      const g = this.black.near();
      if (g && g.z < 3) return { id: 'jail', label: `Press E — Talk to ${g.name}`, target: g.id };
    }
    const j = this.inJail;
    if (j) {
      if (j.leads) return this.cine ? null : { id: 'jail', label: 'Press E — Skip ahead', target: 'skip' };
      if (j.slipAway) return { id: 'jail', label: 'Press E — Slip out through the red door', target: 'slip' };
      if (j.riot > 0 || j.fighting || j.heat === 'held') return null;
      const a = this.jailed && this.wingNow !== 'max' ? j.near(1.9) : null;
      if (a && !d.spots.some((q) => Math.hypot(this.playerPos.x - q.pos.x, this.playerPos.z - q.pos.z) < q.radius)) return { id: 'jail', label: `Press E — Talk to ${a.name}`, target: a.id };
    }
    // Always let the player leave cleanly when standing right in front of the exit door
    for (const sp of d.spots) {
      if (sp.id === 'exit') {
        const ed = Math.hypot(this.playerPos.x - sp.pos.x, this.playerPos.z - sp.pos.z);
        if (ed < 1.85) return { id: 'spot', label: sp.label, target: sp.id };
      }
    }
    // Prioritize talking to interior NPCs (including across counters like Marco at the bar or Officer Hale through jail bars!)
    let best: WorldPrompt | null = null;
    let bestScore = 1e9;
    for (const n of d.npcs) {
      if (n.away) continue;
      const dist = Math.hypot(
        this.playerPos.x - (d.origin.x + n.person.group.position.x),
        this.playerPos.z - (d.origin.z + n.person.group.position.z)
      );
      const isQuest = !!this.activeStoryNpc && n.dialogue === this.activeStoryNpc;
      const reach = isQuest ? 3.8 : 3.2;
      const score = isQuest ? dist - 1.2 : dist;
      if (dist < reach && score < bestScore) {
        bestScore = score;
        const label = isQuest && this.activeStoryGoal
          ? `Press E — ★ ${this.activeStoryGoal} (${n.name})`
          : `Press E — Talk to ${n.name} (${n.role})`;
        best = { id: 'talk', label, target: n.id };
      }
    }
    if (best) return best;
    for (const sp of d.spots) {
      if (sp.id === 'hatch' && !this.below.inside()) continue; // some things you only see once you know to look
      const dist = Math.hypot(this.playerPos.x - sp.pos.x, this.playerPos.z - sp.pos.z);
      if (dist < sp.radius) return { id: 'spot', label: sp.label, target: sp.id };
    }
    return null;
  }

  public getNpcDialogueKey(npcId: string): { key: string; name: string } | null {
    const d = this.interiorId ? this.interiors.get(this.interiorId) : null;
    const n = d?.npcs.find((x) => x.id === npcId);
    return n ? { key: n.dialogue, name: n.name } : null;
  }

  // Dense mid-rise city blocks around the plaza so the hero area sits inside a real city, not empty land.
  private buildCityBlocks(): void {
    // Dark concrete city floor (replaces the empty green field around the core)
    const tarmac = new THREE.MeshStandardMaterial({ color: '#4a4b4e', roughness: 0.94, metalness: 0 });
    addAsphalt(tarmac, { manholes: false });
    const cityFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(920, 640),
      tarmac
    );
    cityFloor.rotation.x = -Math.PI / 2;
    cityFloor.position.set(0, -0.04, 10);
    cityFloor.receiveShadow = true;
    this.scene.add(cityFloor);

    const tones = ['#8ea2ad', '#f0c3ac', '#b4d8cd', '#e8e4d8', '#e9cf9e'];
    const mats = tones.map((tone, i) => {
      const { map, emissiveMap, ormMap } = createSkyscraperFacadeTextures(40 + i * 7, tone, 5, 10, (['glass', 'stucco', 'deco', 'concrete', 'stucco'] as const)[i]);
      for (const t of [map, emissiveMap]) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
      }
      const mat = new THREE.MeshStandardMaterial({
        map,
        emissiveMap,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.75,
        roughnessMap: ormMap,
        metalnessMap: ormMap,
        roughness: 1,
        metalness: 1,
        envMapIntensity: 1.35,
      });
      addTowerGlass(mat, 5, 10);
      this.windowMaterials.push(mat);
      return mat;
    });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#757a83', roughness: 0.85 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff3b30' });
    const neonCols = ['#38bdf8', '#f472b6', '#a855f7', '#fbbf24', '#34d399'];

    // Deterministic pseudo-random so the city looks the same every load
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    // Each zone: x range, z range, which side the shopfront faces, height range and detail level.
    // Gaps at x -62..-26 (cross avenue), +-228..252 (outer avenues) and z 72..88 (south road) stay clear.
    type Zone = { x0: number; x1: number; z0: number; z1: number; frontZ: 'south' | 'north'; hMin: number; hRng: number; detail: boolean };
    const zones: Zone[] = [];
    const bandsX = [[-392, -254], [-226, -66], [76, 226], [254, 392]];
    const bandsFar = [[-392, -254], [-226, -62], [-26, 226], [254, 392]];
    const bandsSouth = [[-392, -254], [-226, -66], [30, 226], [254, 392]];
    for (const [x0, x1] of bandsX) zones.push({ x0, x1, z0: -76, z1: -26, frontZ: 'south', hMin: 24, hRng: 46, detail: x0 > -190 && x1 < 190 });
    for (const [x0, x1] of bandsSouth) zones.push({ x0, x1, z0: 30, z1: 72, frontZ: 'north', hMin: 24, hRng: 46, detail: x0 > -190 && x1 < 190 });
    for (const [x0, x1] of bandsFar) if (x0 !== -392 && x0 !== 254) zones.push({ x0, x1, z0: -252, z1: -184, frontZ: 'south', hMin: 55, hRng: 85, detail: false });
    for (const [x0, x1] of bandsFar) if (x0 !== -226 && x0 !== 254) zones.push({ x0, x1, z0: 92, z1: 158, frontZ: 'north', hMin: 30, hRng: 60, detail: false });

    let blockIdx = 0;
    for (const zn of zones) {
      let x = zn.x0;
      while (x < zn.x1) {
        const w = 16 + rnd() * 10;
        const d = 18 + rnd() * 8;
        const h = zn.hMin + rnd() * zn.hRng;
        const cx = x + w / 2;
        const cz = zn.frontZ === 'south' ? zn.z1 - d / 2 : zn.z0 + d / 2;
        x += w + 3 + rnd() * 3;
        if (cx + w / 2 > zn.x1 + 8) break;
        const hh = blockIdx === 2 ? 64 : h;
        this.blockRects.push({ x: cx, z: cz, w, d });
        blockIdx++;

        const geo = new THREE.BoxGeometry(w, hh, d);
        const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
        for (let k = 0; k < uv.count; k++) {
          if (k >= 8 && k < 16) uv.setXY(k, 0.01, 0.01); // roof: plain wall, not windows
          else uv.setXY(k, uv.getX(k) * ((k < 8 ? d : w) / 14), uv.getY(k) * (hh / 28));
        }
        const mat = mats[Math.floor(rnd() * mats.length)];
        const body = new THREE.Mesh(geo, mat);
        body.position.set(cx, hh / 2, cz);
        body.castShadow = true;
        body.receiveShadow = true;
        this.scene.add(body);
        this.addSolidBox(body);

        // Lit ground-floor shopfront strip facing the boulevard
        const frontSign = zn.frontZ === 'south' ? 1 : -1;
        if (zn.detail) {
        const shop = new THREE.Mesh(this.shopWindow(w + 0.4, 4.4, 0.5), this.shopMat);
        shop.position.set(cx, 2.4, cz + frontSign * (d / 2 + 0.05));
        this.scene.add(shop);
        const neon = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.7, 0.5, 0.3),
          new THREE.MeshBasicMaterial({ color: neonCols[Math.floor(rnd() * neonCols.length)] })
        );
        neon.position.set(cx, 5.3, cz + frontSign * (d / 2 + 0.3));
        this.scene.add(neon);
        }

        // Crown: setback tier + rooftop plant + antenna with blinking beacon
        const tierH = 3 + rnd() * 5;
        const tier = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, tierH, d * 0.66), roofMat);
        tier.position.set(cx, hh + tierH / 2, cz);
        this.scene.add(tier);
        const rim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.7, d + 0.5), roofMat);
        rim.position.set(cx, hh + 0.1, cz);
        this.scene.add(rim);
        for (let k = 0; k < (zn.detail ? 2 : 0); k++) {
          const ac = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 2.4), roofMat);
          ac.position.set(cx + (k ? 1 : -1) * w * 0.3, hh + 0.7, cz + (rnd() - 0.5) * d * 0.5);
          this.scene.add(ac);
        }
        if (hh > 42) {
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 9, 5), roofMat);
          mast.position.set(cx, hh + tierH + 4.5, cz);
          this.scene.add(mast);
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), beaconMat);
          b.position.set(cx, hh + tierH + 9.2, cz);
          this.scene.add(b);
          this.blinkers.push(b);
        }

        // Live LED ticker screen on the tallest west block, facing the plaza
        if (blockIdx === 3 && !this.tickerTex) {
          const cv = document.createElement('canvas');
          cv.width = 512;
          cv.height = 192;
          this.tickerCtx = cv.getContext('2d');
          this.tickerTex = new THREE.CanvasTexture(cv);
          const screen = new THREE.Mesh(
            new THREE.PlaneGeometry(24, 9),
            new THREE.MeshBasicMaterial({ map: this.tickerTex, toneMapped: false })
          );
          screen.position.set(cx + w / 2 + 0.12, Math.max(Math.min(hh * 0.6, 34), hh - 9), cz); // high enough to clear the roofs next door
          screen.rotation.y = Math.PI / 2;
          this.scene.add(screen);
        }
      }
    }
  }

  private updateTicker(dt: number): void {
    if (!this.tickerCtx || !this.tickerTex) return;
    this.tickerT += dt;
    if (this.tickerT < 0.1) return;
    const t = this.simTime;
    this.tickerT = 0;
    const g = this.tickerCtx;
    g.fillStyle = '#050b18';
    g.fillRect(0, 0, 512, 192);
    g.fillStyle = '#38bdf8';
    g.font = 'bold 54px sans-serif';
    g.fillText('AVERON LIVE', 22, 66);
    g.fillStyle = '#0ea5e9';
    g.fillRect(22, 80, 468, 4);
    const items = ['ASX  ▲ 1.42%', 'TECH  ▲ 2.9%', 'GOLD  ▼ 0.4%', 'RETAIL  ▲ 0.8%', 'ENERGY  ▼ 1.1%', 'AVRN  ▲ 4.2%'];
    g.font = 'bold 44px sans-serif';
    const text = items.join('     ');
    const w = g.measureText(text).width;
    const off = (t * 70) % w;
    for (let rep = 0; rep < 2; rep++) {
      let x = 22 - off + rep * w;
      for (const it of items) {
        g.fillStyle = it.includes('▲') ? '#34d399' : '#f87171';
        g.fillText(it, x, 148);
        x += g.measureText(it + '     ').width;
      }
    }
    this.tickerTex.needsUpdate = true;
  }

  private buildFountainAndCafeTerrace(): void {
    const fx = FOUNTAIN_X;
    const fz = FOUNTAIN_Z;
    this.fountain = new Fountain(this.scene, fx, fz);
    // Exact circular collider matching the 10.35m round stone basin (eliminates 4 invisible square corner walls!)
    this.fountain.basin.userData.solid = false;
    this.solids.cyl(fx, fz, 10.35, 0, 1.9);

    // Blue-white underwater / uplights
    const fLight = new THREE.PointLight('#38bdf8', 34, 46);
    fLight.position.set(fx, 5.0, fz);
    this.scene.add(fLight);
    this.nightLights.push(fLight);
    const fLightLow = new THREE.PointLight('#e0f2fe', 14, 30);
    fLightLow.position.set(fx, 2.4, fz + 3);
    this.scene.add(fLightLow);
    this.nightLights.push(fLightLow);
    this.cafe = new CafeTerrace(this.scene, [{ x: 22, z: -24 }, { x: 29, z: -24 }, { x: 22, z: -33 }, { x: 29, z: -33 }], 0.32);
    this.colliders.push(...this.cafe.solid);
    const cafeLight = new THREE.PointLight('#ffcf80', 18, 28);
    cafeLight.position.set(25, 4.8, -28.5);
    this.scene.add(cafeLight);
    this.nightLights.push(cafeLight);

    // Maya Lin NPC standing peacefully by the Fountain (interactive Press E!)
    const maya = this.createPedestrian(2, false);
    maya.group.position.set(-18, 0.32, -24);
    maya.group.rotation.y = Math.PI / 3;
    this.scene.add(maya.group);
  }

  private buildStreetFurnitureAndTrees(): void {
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#1e2430', roughness: 0.35, metalness: 0.72 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#9c643a', roughness: 0.68 });
    const warmGlow = new THREE.MeshBasicMaterial({ color: '#ffd484' });
    const planterMat = new THREE.MeshStandardMaterial({ color: '#cfd5df', roughness: 0.5 });
    const hedgeMat = new THREE.MeshStandardMaterial({ color: '#2b6336', roughness: 0.85 });

    // Modern Street Lamp Posts
    for (let lxi = -12; lxi <= 12; lxi++) {
      const lx = 8 + lxi * 32;
      if (Math.abs(lx + 240) < 14 || Math.abs(lx - 240) < 14) continue; // keep the avenue junctions clear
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

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.18, 0.5), warmGlow);
        head.position.set(lx, 7.95, lz + armDir * 2.1);
        this.scene.add(head);

        if ((lx === -56 || lx === -24 || lx === 8 || lx === 40) && lz === 14.2) {
          const pl = new THREE.PointLight('#ffd084', 22, 38);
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

    // Wooden Benches with Warm Under-Glow LEDs (solid!)
    for (const b of [
      { x: -24, z: 16.5, ry: 0 },
      { x: 14, z: 16.5, ry: 0 },
      { x: -8, z: -17.5, ry: Math.PI },
      { x: -20, z: -28, ry: Math.PI / 2 },
      { x: 4, z: -28, ry: -Math.PI / 2 },
    ]) {
      const grp = new THREE.Group();
      grp.position.set(b.x, 0.32, b.z);
      grp.rotation.y = b.ry;
      for (let k = 0; k < 5; k++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 0.18), woodMat);
        slat.position.set(0, 0.76, -0.42 + k * 0.225);
        slat.castShadow = true;
        grp.add(slat);
      }
      for (let k = 0; k < 4; k++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.17, 0.07), woodMat);
        slat.position.set(0, 1.02 + k * 0.22, -0.52 - k * 0.035);
        slat.castShadow = true;
        grp.add(slat);
      }
      for (const lx of [-1.6, 1.6]) {
        for (const [w, h, d, y, z] of [[0.1, 0.74, 0.1, 0.37, 0.45], [0.1, 1.76, 0.1, 0.88, -0.6], [0.1, 0.09, 1.1, 0.68, -0.05], [0.1, 0.08, 1.0, 1.12, -0.08], [0.1, 0.45, 0.08, 0.92, 0.42]]) {
          const iron = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkMetal);
          iron.position.set(lx, y, z);
          grp.add(iron);
        }
      }
      this.scene.add(grp);
      this.addSolidBox(grp);
    }

    // Stone planters with clipped hedges and leafy trees
    const leaves = new LeafCards();
    const hedgeCol = new THREE.Color('#3f7d3c');
    const rimMat = new THREE.MeshStandardMaterial({ color: '#e4e0d7', roughness: 0.55 });
    for (const ts of [
      { x: -34, z: 15.8, species: 'palm' as const },
      { x: -16, z: 15.8, species: 'palm' as const },
      { x: 24, z: 15.8, species: 'oak' as const },
      { x: 48, z: 15.8, species: 'palm' as const },
      { x: -26, z: -16.5, species: 'palm' as const },
      { x: 16, z: -16.5, species: 'oak' as const },
      { x: 30, z: -18.5, species: 'palm' as const },
      { x: -24, z: -42, species: 'palm' as const },
    ]) {
      const planter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 4.2), planterMat);
      planter.position.set(ts.x, 0.6, ts.z);
      planter.castShadow = true;
      planter.receiveShadow = true;
      this.scene.add(planter);
      this.addSolidBox(planter);

      const hedge = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.65, 3.6), hedgeMat);
      hedge.position.set(ts.x, 1.2, ts.z);
      this.scene.add(hedge);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.16, 4.5), rimMat);
      lip.position.set(ts.x, 1.06, ts.z);
      this.scene.add(lip);
      leaves.hedge(ts.x, 1.28, ts.z, 3.7, 0.6, 3.7, hedgeCol, seeded(ts.x + ts.z * 3 + 500));

      if (ts.species === 'palm') this.planterPalms.push([ts.x, ts.z]);
      else this.buildLushLeafTree(ts.x, ts.z, ts.species, leaves);
    }
    this.scene.add(leaves.mesh());
  }

  private planterPalms: [number, number][] = [];

  private buildLushLeafTree(x: number, z: number, species: 'oak' | 'evergreen' | 'maple' | 'blossom', leaves: LeafCards): void {
    const rnd = seeded(x * 3 + z + 900);
    const grp = new THREE.Group();
    grp.position.set(x, 0.9, z);
    const barkMat = new THREE.MeshStandardMaterial({ color: '#5c3f2a', roughness: 0.9 });

    const trunkH = species === 'evergreen' ? 6.6 : 5.0;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.56, trunkH, 8), barkMat);
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;
    grp.add(trunk);

    const palettes: Record<typeof species, [string, string]> = {
      oak: ['#286434', '#3f8c4d'],
      maple: ['#c45022', '#e88a35'],
      blossom: ['#de86a2', '#f7c2d4'],
      evergreen: ['#1f4a2c', '#2c6b3d'],
    };
    const [darkHex, lightHex] = palettes[species];
    const matDark = new THREE.MeshStandardMaterial({ color: darkHex, roughness: 0.86 });
    const matCore = new THREE.MeshStandardMaterial({ color: new THREE.Color(darkHex).multiplyScalar(0.62), roughness: 0.95, vertexColors: true });

    const matBark = new THREE.MeshStandardMaterial({ color: '#1d3826', roughness: 0.95 });
    if (species === 'evergreen') {
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.95, 7.4, 10).toNonIndexed(), matBark);
      core.position.y = 5.6;
      core.castShadow = true;
      grp.add(core);
      leaves.pine(x, 2.6, z, 3.1, 7.6, 15, 18, new THREE.Color('#3b7a4c'), rnd);
    } else {
      // Forked organic bark branches
      for (const b of [
        { ox: 0.95, oy: 4.7, oz: 0.55, rx: 0.36, rz: -0.52 },
        { ox: -0.95, oy: 4.8, oz: -0.45, rx: -0.32, rz: 0.54 },
        { ox: 0.2, oy: 4.9, oz: -0.95, rx: -0.5, rz: -0.1 },
      ]) {
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 2.9, 6), barkMat);
        br.position.set(b.ox, b.oy, b.oz);
        br.rotation.set(b.rx, 0, b.rz);
        grp.add(br);
      }

      // Layered sculpted foliage clusters (zero alpha-card flicker on Safari!)
      const spots = [
        [0, 6.8, 0, 2.35, 1],
        [1.75, 6.2, 0.95, 1.75, 0],
        [-1.75, 6.3, -0.9, 1.8, 0],
        [1.25, 6.1, -1.35, 1.65, 1],
        [-1.35, 6.0, 1.35, 1.7, 1],
        [0.35, 7.9, -0.55, 1.6, 1],
        [-0.55, 7.7, 0.65, 1.5, 0],
      ];
      const mid = new THREE.Vector3(x, 0.9 + 6.2, z);
      for (const [ox, oy, oz, rad, tone] of spots) {
        // A solid core keeps the tree opaque and casts the shadow; the leaves in front give it its shape
        const puff = new THREE.Mesh(this.foliageGeo(rad, ox * 3.1 + oz * 1.3 + rad, 2), matCore);
        puff.position.set(ox, oy, oz);
        puff.scale.set(0.8, 0.64, 0.78);
        const col = new THREE.Color(tone === 1 ? lightHex : darkHex).lerp(new THREE.Color(lightHex), 0.35);
        leaves.clump(new THREE.Vector3(x + ox, 0.9 + oy, z + oz), rad * 1.04, Math.round(rad * rad * 27), 1.3, col, mid, rnd);
        puff.castShadow = true;
        grp.add(puff);
      }
    }

    this.scene.add(grp);
    this.addSolidBox(trunk);
  }


  /** Organic, lumpy foliage blob with a light-top / dark-bottom vertex gradient (replaces faceted low-poly balls). */
  private foliageGeo(radius: number, seed: number, detail = 3): THREE.BufferGeometry {
    let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(radius, detail);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g = mergeVertices(g, 1e-4);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = v.clone().normalize();
      const bump =
        Math.sin(n.x * 5.1 + seed) * Math.cos(n.y * 4.3 + seed * 1.7) * 0.5 +
        Math.sin(n.z * 7.3 + seed * 2.3) * Math.sin(n.x * 9.7 + seed) * 0.28 +
        Math.sin(n.y * 13.1 + n.z * 11.3 + seed) * 0.12;
      v.multiplyScalar(1 + bump * 0.16);
      pos.setXYZ(i, v.x, v.y, v.z);
      const shade = 0.58 + 0.5 * (n.y * 0.5 + 0.5) + bump * 0.18;
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = Math.max(0.35, Math.min(1.1, shade));
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  /**
   * Sculpted GTA-inspired Supercar / Coupe / SUV built with THREE.ExtrudeGeometry
   * curved fastback side profile + PMREM metallic reflections + alloy rims & brake calipers!
   */
  private beam: THREE.Mesh | null = null;

  /** Headlights thrown on the road ahead of whatever the player is driving. */
  private updateBeam(night: number): void {
    const on = this.isDriving && night > 0.15 && !this.interiorId;
    if (!this.beam) {
      if (!on) return;
      const cv = document.createElement('canvas');
      cv.width = 128; cv.height = 256;
      const x = cv.getContext('2d')!, im = x.createImageData(128, 256);
      for (let j = 0; j < 256; j++) for (let i = 0; i < 128; i++) {
        const d = 1 - j / 255; // 0 at the bumper, 1 at the far end
        let v = 0;
        for (const s of [-1, 1]) {
          const c = 64 + s * (9 + d * 13), w = 7 + d * 27;
          v += Math.exp(-(((i - c) / w) ** 2) * 1.6) * Math.min(1, d * 14) * Math.pow(1 - d, 1.25) * (0.55 + 0.75 * Math.exp(-(((d - 0.2) / 0.16) ** 2)));
        }
        const k = (j * 128 + i) * 4, a = Math.min(1, v) * Math.min(1, Math.min(i, 127 - i) / 14);
        im.data[k] = 255; im.data[k + 1] = 238; im.data[k + 2] = 208; im.data[k + 3] = a * 255;
      }
      x.putImageData(im, 0, 0);
      const map = new THREE.CanvasTexture(cv);
      map.colorSpace = THREE.SRGBColorSpace;
      this.beam = new THREE.Mesh(
        new THREE.PlaneGeometry(13, 34).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 19),
        new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
      );
      this.beam.userData.solid = false;
      this.beam.renderOrder = 2;
      this.scene.add(this.beam);
    }
    this.beam.visible = on;
    if (!on) return;
    this.beam.position.set(this.heroCarPos.x, this.heroCarPos.y + 0.12, this.heroCarPos.z);
    this.beam.rotation.y = this.heroCarYaw;
    (this.beam.material as THREE.MeshBasicMaterial).color.setScalar((0.2 + night * 0.4) * (this.cur.wear?.lamps ?? 1));
  }

  private carLightMat: THREE.MeshBasicMaterial | null = null;
  private cabinMat: THREE.MeshPhysicalMaterial | null = null;
  private createSculptedCar(colorHex: string, isSports: boolean, isSUV: boolean, livery: Livery = 'plain'): THREE.Group {
    const grp = new THREE.Group();
    const geo = buildCar(isSports ? 'sport' : isSUV ? 'suv' : 'sedan', livery, false, true);
    this.carLightMat ??= new THREE.MeshBasicMaterial({ vertexColors: true });
    this.cabinMat ??= carMaterial('#ffffff', undefined, true);
    const drive: CarDrive = { uSpin: { value: 0 }, uSteer: { value: 0 } };
    const shell = new THREE.Group(); // leans and dives on its springs
    const body = new THREE.Mesh(geo.body, carMaterial(colorHex, drive));
    body.castShadow = body.receiveShadow = true;
    const glass = new THREE.Mesh(geo.glass, carGlass());
    glass.castShadow = true;
    glass.renderOrder = 3;
    const cabin = new THREE.Mesh(geo.cabin, this.cabinMat), driver = new THREE.Mesh(geo.driver, this.cabinMat);
    const brakes = new THREE.Mesh(geo.brakes, (this.brakeMat ??= new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3.2, 3.2, 3.2) })));
    driver.visible = brakes.visible = false;
    const lights = new THREE.Mesh(geo.lights, this.carLightMat);
    body.userData.panel = 'body'; glass.userData.panel = 'glass'; lights.userData.panel = brakes.userData.panel = 'lamp';
    shell.add(body, lights, glass, cabin, driver, brakes);
    grp.add(shell);
    grp.userData.look = { kind: isSports ? 'sport' : isSUV ? 'suv' : 'sedan', color: colorHex, livery } satisfies CarLook;
    grp.scale.setScalar(CAR_SCALE);
    grp.userData.car = { drive, shell, driver, brakes, body } satisfies CarRig;
    this.setPlate(grp, livery === 'police' ? `POL ${100 + (this.plateNo++ % 90)}` : plateOf(this.plateNo++ % 128));
    return grp;
  }
  private plateNo = 40;
  private brakeMat: THREE.MeshBasicMaterial | null = null;

  /** Any vehicle on the road, ready to drive. */
  private createRide(l: CarLook): THREE.Group {
    if (l.kind !== 'van' && l.kind !== 'bus') {
      const g = this.createSculptedCar(l.color, l.kind === 'sport', l.kind === 'suv', l.livery);
      if (l.livery === 'taxi') this.addTaxiSign(g);
      return g;
    }
    const grp = new THREE.Group(), shell = new THREE.Group(), drive: CarDrive = { uSpin: { value: 0 }, uSteer: { value: 0 } };
    const body = new THREE.Mesh(buildTruck(l.kind), carMaterial('#ffffff', drive));
    body.castShadow = body.receiveShadow = true;
    const L = l.kind === 'bus' ? 5.5 : 3.1, W = l.kind === 'bus' ? 1 : 0.82;
    const lamps = (z: number, y: number, m: THREE.Material): THREE.Mesh => new THREE.Mesh(mergeGeometries([-1, 1].map((x) => new THREE.BoxGeometry(0.26, 0.16, 0.04).translate(x * W, y, z)))!, m);
    const brakes = lamps(-L - 0.02, 0.95, (this.truckBrake ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.15, 0.08) })));
    const driver = new THREE.Mesh(); // behind dark glass
    body.userData.panel = 'body'; brakes.userData.panel = 'lamp';
    brakes.visible = false;
    shell.add(body, brakes, driver);
    grp.add(shell);
    grp.userData.look = l;
    grp.userData.car = { drive, shell, driver, brakes, body } satisfies CarRig;
    return grp;
  }
  private truckBrake: THREE.MeshBasicMaterial | null = null;

  private addTaxiSign(grp: THREE.Group): void {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.15, 0.2), new THREE.MeshBasicMaterial({ color: '#fff3b0' }));
    sign.position.set(0, 1.53, -0.35);
    (grp.userData.car as CarRig).shell.add(sign);
  }

  private policeCar: THREE.Group | null = null;
  private policeLights: THREE.MeshBasicMaterial[] = [];
  private policeTimer = 0;

  private makePoliceModel(): { group: THREE.Group; lights: THREE.MeshBasicMaterial[] } {
    const g = this.createSculptedCar('#ffffff', false, false, 'police');
    const rig = g.userData.car as CarRig;
    rig.driver.visible = true;
    const red = new THREE.MeshBasicMaterial({ color: '#ff1e1e' });
    const blue = new THREE.MeshBasicMaterial({ color: '#2a5bff' });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.05, 0.3), new THREE.MeshStandardMaterial({ color: '#0c0d10', roughness: 0.4 }));
    base.position.set(0, 1.48, -0.38);
    const l1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.4, 4, 10).rotateZ(Math.PI / 2).scale(1, 1, 1.7), red);
    l1.position.set(-0.31, 1.55, -0.38);
    const l2 = new THREE.Mesh(l1.geometry, blue);
    l2.position.set(0.31, 1.55, -0.38);
    rig.shell.add(base, l1, l2, doorSign('POLICE', '#0c1320'));
    g.visible = false;
    this.scene.add(g);
    return { group: g, lights: [red, blue] };
  }

  private buildPoliceCar(): void {
    const m = this.makePoliceModel();
    this.policeCar = m.group;
    this.policeLights = m.lights;
  }

  /** A police car pulls up behind the player's car with flashing lights. */
  public spawnPoliceStop(): void {
    if (!this.policeCar) return;
    const fx = Math.sin(this.heroCarYaw);
    const fz = Math.cos(this.heroCarYaw);
    this.policeCar.position.set(this.heroCarPos.x - fx * 7.5, 0.02, this.heroCarPos.z - fz * 7.5);
    this.policeCar.rotation.y = this.heroCarYaw;
    this.policeCar.visible = true;
    this.policeTimer = 7;
  }

  private createPedestrian(idx: number, isPlayer = false): Human { return buildHuman(idx, isPlayer); }

  private buildAmbientTrafficAndCrowd(): void {
    // 1. DRIVABLE Hero Glossy Black GT Supercar!
    this.heroCarGroup = this.createSculptedCar('#141a26', true, false);
    this.heroCarGroup.position.copy(this.heroCarPos);
    this.heroCarGroup.rotation.y = this.heroCarYaw;
    this.scene.add(this.heroCarGroup);
    this.ownCar = this.cur = { id: 0, ride: { kind: 'sport', color: '#141a26', livery: 'plain' }, look: 'AVERON GT', group: this.heroCarGroup, pos: this.heroCarPos, yaw: this.heroCarYaw, hp: 100, own: true, name: 'AVERON GT', target: false, fuel: 100 };
    this.setupCrime();
    this.buildUndercroftDoor();
    this.hide = new Hideaways({
      scene: this.scene, solids: this.solids, clear: (x, z, q) => this.street.clearSpots(x, z, q), groundAt: (x, z) => this.solids.floorAt(x, z, 0.6) ?? 0.17,
      lamp: (x, y, z, hex, power, range) => { this.lights.sources.push({ pos: new THREE.Vector3(x, y, z), color: new THREE.Color(hex), intensity: power, distance: range, decay: 1.5, night: true }); },
    });
    this.folk = new Folk({
      scene: this.scene, solids: this.solids, clear: (x, z, q) => this.street.clearSpots(x, z, q), ground: (x, z) => this.solids.floorAt(x, z, 0.6) ?? 0.17,
      lamp: (x, y, z, hex, power, range) => { this.lights.sources.push({ pos: new THREE.Vector3(x, y, z), color: new THREE.Color(hex), intensity: power, distance: range, decay: 1.5, night: true }); },
      human: (i, wear) => buildHuman(i, false, wear),
      blocked: (x, z, r) => this.crime.host.blocked(x, z, r),
    });
    this.services = new CityServices(this.scene, this.street, this.colliders, this.lights.sources);
    this.setupHeists();
    const fronts = [...this.services.statics, ...this.heist.statics];
    for (const o of fronts) this.solids.collect(o, new Set());
    batchStatic(this.scene, new Set(), new Set(this.windowMaterials), 170, fronts);
    this.services.onBurst = () => playSfx('firework');

    // 2. Parked Luxury Sedans (solid!)
    for (const pk of [
      { x: -68, z: -10.2, ry: -Math.PI / 2, col: '#f1f5f9', suv: false },
      { x: 64, z: 10.2, ry: Math.PI / 2, col: '#1d4ed8', suv: true },
    ]) {
      const c = this.createSculptedCar(pk.col, false, pk.suv);
      c.position.set(pk.x, 0.02, pk.z);
      c.rotation.y = pk.ry;
      this.scene.add(c);
      this.addSolidBox(c);
    }

    // 3. Moving Boulevard + Flyover Traffic
    for (const cs of [
      { col: '#dc2626', sports: true, suv: false, z: 6.2, y: 0.02, dir: 1, posX: -120, speed: 16 },
      { col: '#f8fafc', sports: false, suv: false, z: 6.2, y: 0.02, dir: 1, posX: 25, speed: 15 },
      { col: '#2563eb', sports: false, suv: true, z: -6.2, y: 0.02, dir: -1, posX: 110, speed: 15.5 },
      { col: '#f97316', sports: true, suv: false, z: -6.2, y: 0.02, dir: -1, posX: -45, speed: 16.5 },
      { col: '#facc15', sports: false, suv: false, z: 2.8, y: 0.02, dir: 1, posX: -60, speed: 12 },
      { col: '#7c3aed', sports: true, suv: false, z: 2.8, y: 0.02, dir: 1, posX: 70, speed: 12 },
      { col: '#e2e8f0', sports: false, suv: true, z: 2.8, y: 0.02, dir: 1, posX: -150, speed: 12 },
      { col: '#0f172a', sports: false, suv: false, z: -2.8, y: 0.02, dir: -1, posX: 20, speed: 13 },
      { col: '#ef4444', sports: false, suv: false, z: -2.8, y: 0.02, dir: -1, posX: 130, speed: 13 },
      { col: '#14b8a6', sports: false, suv: true, z: -2.8, y: 0.02, dir: -1, posX: -90, speed: 13 },
      { col: '#fb923c', sports: false, suv: false, z: 2.8, y: 0.02, dir: 1, posX: 190, speed: 12 },
      { col: '#22d3ee', sports: true, suv: false, z: 2.8, y: 0.02, dir: 1, posX: 280, speed: 12 },
      { col: '#a3e635', sports: false, suv: true, z: 2.8, y: 0.02, dir: 1, posX: -250, speed: 12 },
      { col: '#f43f5e', sports: false, suv: false, z: 2.8, y: 0.02, dir: 1, posX: -340, speed: 12 },
      { col: '#e5e7eb', sports: false, suv: false, z: -2.8, y: 0.02, dir: -1, posX: 230, speed: 13 },
      { col: '#1e40af', sports: false, suv: true, z: -2.8, y: 0.02, dir: -1, posX: 320, speed: 13 },
      { col: '#fde047', sports: true, suv: false, z: -2.8, y: 0.02, dir: -1, posX: -200, speed: 13 },
      { col: '#9333ea', sports: false, suv: false, z: -2.8, y: 0.02, dir: -1, posX: -310, speed: 13 },
      { col: '#cbd5e1', sports: false, suv: false, z: -92.5, y: 14.72, dir: 1, posX: -130, speed: 22 },
      { col: '#10b981', sports: true, suv: false, z: -99.5, y: 14.72, dir: -1, posX: 40, speed: 23 },
    ]) {
      const taxi = cs.col === '#facc15';
      const grp = this.createSculptedCar(cs.col, cs.sports, cs.suv, taxi ? 'taxi' : 'plain');
      if (taxi) this.addTaxiSign(grp);
      (grp.userData.car as CarRig).driver.visible = true;
      this.scene.add(grp);
      this.cars.push({
        group: grp,
        fixedZ: cs.z,
        y: cs.y,
        minX: cs.y > 1 ? -175 : -395,
        maxX: cs.y > 1 ? 175 : 395,
        dir: cs.dir,
        posX: cs.posX,
        speed: cs.speed,
      });
    }

    this.buildPoliceCar();

    // 4. Walking Pedestrians (clear of bollards!)
    const routes: THREE.Vector3[][] = [
      [new THREE.Vector3(-90, 0.32, 19.5), new THREE.Vector3(90, 0.32, 19.5), new THREE.Vector3(90, 0.32, 23.5), new THREE.Vector3(-90, 0.32, 23.5)],
      [new THREE.Vector3(60, 0.32, -17.5), new THREE.Vector3(-25, 0.32, -17.5), new THREE.Vector3(-25, 0.32, -38), new THREE.Vector3(35, 0.32, -38)],
      [new THREE.Vector3(-30, 0.32, 19.5), new THREE.Vector3(-30, 0.32, -17.5), new THREE.Vector3(-22, 0.32, -17.5), new THREE.Vector3(-22, 0.32, 19.5)],
    ];

    routes.push(
      [new THREE.Vector3(100, 0.32, 19.5), new THREE.Vector3(380, 0.32, 19.5), new THREE.Vector3(380, 0.32, 23.5), new THREE.Vector3(100, 0.32, 23.5)],
      [new THREE.Vector3(-100, 0.32, 19.5), new THREE.Vector3(-380, 0.32, 19.5), new THREE.Vector3(-380, 0.32, 23.5), new THREE.Vector3(-100, 0.32, 23.5)],
      [new THREE.Vector3(90, 0.32, -17.5), new THREE.Vector3(380, 0.32, -17.5), new THREE.Vector3(380, 0.32, -21.5), new THREE.Vector3(90, 0.32, -21.5)],
      [new THREE.Vector3(-90, 0.32, -17.5), new THREE.Vector3(-380, 0.32, -17.5), new THREE.Vector3(-380, 0.32, -21.5), new THREE.Vector3(-90, 0.32, -21.5)]
    );
    for (let i = 0; i < 76; i++) {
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

    // 5. 3 Aerial Skyline Drones
    const droneBodyMat = new THREE.MeshStandardMaterial({ color: '#1e2430', metalness: 0.75, roughness: 0.25 });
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
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => this.keys.clear());

    const el = this.renderer.domElement;
    el.addEventListener('mousedown', (e) => {
      if (e.target === el && (e.button === 0 || e.button === 2)) {
        if (this.armedNow() || (this.mouseLook && !this.frozen)) {
          if (!this.locked) this.lockPointer();
          if (this.armedNow()) { if (e.button === 2) this.guns.aiming = true; else this.guns.press(); if (this.locked) return; }
        }
        this.isDragging = true;
        this.dragPx = 0;
        this.clickBtn = e.button;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });
    document.addEventListener('pointerlockchange', () => this.onLockChange?.(this.locked));
    window.addEventListener('keyup', (e) => { if (e.code === 'KeyQ') this.guns.release(); });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.guns.aiming = false;
      if (e.button === 0) this.guns.release();
      if (this.isDragging && this.dragPx < 6 && this.clickBtn === 0 && !this.guns.gun) this.throwPunch(); // a click punches, a drag looks around
      this.isDragging = false;
    });
    window.addEventListener('mousemove', (e) => {
      const cap = this.locked;
      if ((!this.isDragging && !cap) || this.activeShotIdx >= 0 || this.frozen) return;
      const sens = this.lookSpeed * (cap ? 0.42 : 1) * (this.guns.aiming ? 0.55 : 1);
      const dx = (cap ? e.movementX : e.clientX - this.lastMouseX) * sens;
      const dy = (cap ? e.movementY : e.clientY - this.lastMouseY) * sens;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.dragPx += Math.abs(dx) + Math.abs(dy);
      this.lookBy(dx, dy);
    });
    el.addEventListener('wheel', (e) => { // two fingers pinched on a trackpad arrive here as well, with ctrlKey, and would zoom the page
      e.preventDefault();
      this.zoomBy(e.deltaY * (e.deltaMode === 1 ? 16 : 1) * (e.ctrlKey ? 0.008 : 0.0013));
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if ((e.code !== 'Equal' && e.code !== 'Minus') || e.ctrlKey || e.metaKey || this.frozen || document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) return;
      this.zoomBy(e.code === 'Equal' ? -0.1 : 0.1);
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.applyResolution();
    });
  }

  /** Whoever is nearest, whatever else is close by. */
  public talkPrompt(): WorldPrompt | null {
    const p = this.getNearestPrompt();
    if (p && (['talk', 'shady', 'port_talk', 'far_talk'].includes(p.id) || (p.id === 'jail' && p.target !== 'skip' && p.target !== 'slip'))) return p;
    if (this.sprawl || this.boarding.on || this.scenes?.busy || this.cine || this.intro || this.stage || this.interiorId || this.isDriving) return null;
    return this.crime.passer(3.4) ? { id: 'talk', label: '', target: 'ped' } : null;
  }
  public getNearestPrompt(): WorldPrompt | null {
    if (this.sprawl || (this.boarding.on && !this.boarding.early)) return null;
    if (this.scenes?.busy) return this.scenes.lying ? null : { id: 'skip', label: this.scenes.bust.busy ? 'Press E — Go quietly' : 'Press E — Skip ahead' };
    if (this.cine || this.intro || this.stage) return null;
    if (this.interiorId) return this.interiorPrompt();
    const near = !this.isDriving || Math.abs(this.heroCarSpeed) < 1.5 ? this.crime.passer(this.isDriving ? 3.6 : 2.6) : null;
    if (near?.cross) return { id: 'talk', label: `Press E — ${this.isDriving ? 'Wind the window down' : `Talk to ${near.name}`}`, target: 'ped' };
    if (this.isDriving) {
      return { id: 'car', label: `Press E — Exit ${this.cur.own ? 'AVERON GT Supercar' : 'vehicle'}` };
    }
    {
      const q = this.storySpot;
      if (q && Math.hypot(this.playerPos.x - q.x, this.playerPos.z - q.z) < q.r && this.port.mode !== 'ferry') return { id: 'story', label: `Press E — ${q.label}` };
      const b = this.boatPrompt();
      if (b) return { id: 'boat', label: b };
      const f = this.air.mine?.f;
      if (this.air.flying) return f && f.ground && f.v < 2 ? { id: 'plane', label: 'Press E — Climb out' } : null;
    }
    {
      const q = this.folk.near(this.playerPos.x, this.playerPos.z);
      if (q) return { id: 'saga', label: `Press E — ${q.label}`, target: q.id };
    }
    {
      const who = this.crime.wanted.stars ? null : this.shady.person(this.playerPos.x, this.playerPos.z);
      if (who) return { id: 'shady', label: `Press E — Talk to ${who.role === 'lurker' ? `the ${who.name.toLowerCase()}` : who.name}`, target: who.id };
    }
    if (this.playerPos.z < LAND_Z) {
      const p = this.playerPos, who = this.out.person(p.x, p.z), t = this.out.stray;
      if (who) return { id: 'far_talk', label: `Press E — Talk to ${who.name}`, target: who.id };
      if (this.air.near(p.x, p.z, p.y)) return { id: 'plane', label: `Press E — Fly the ${this.air.spec.name}` };
      if (!t.taken && Math.hypot(t.x - p.x, t.z - p.z) < 5.5) return { id: 'stray', label: 'Press E — Steal this aeroplane' };
    }
    const reach = this.carInReach();
    if (this.courtSits() && !this.interiorId && !this.isDriving && Math.hypot(this.playerPos.x - this.stationDoor().x, this.playerPos.z - this.stationDoor().z) < 5) return { id: 'court', label: 'Press E — Go into court' };
    if (reach && reach.kind !== 'parked') return { id: 'car', label: reach.label };
    if (this.roadSave && !this.interiorId && !this.isDriving && !this.digging) {
      const p = this.playerPos;
      if (!this.busyJob() && (this.works?.foreman(p.x, p.z) ?? -1) >= 0) return { id: 'road_crew', label: 'Press E — Ask the foreman for a shift' };
      const h = this.roadSave().holes.find((q) => q.told < 0 && Math.hypot(q.x - p.x, q.z - p.z) < 1.9);
      if (h) return { id: 'pothole', label: 'Press E — Report this pothole', target: String(h.id) };
    }
    if (this.playerPos.z > 150) {
      const p = this.playerPos;
      if (this.port.nearMine(p.x, p.z)) return { id: 'boat', label: `Press E — ${this.swimming ? 'Climb aboard' : 'Take the helm'}` };
      const who = this.port.person(p.x, p.z), s = this.port.spot(p.x, p.z);
      if (who) return { id: 'port_talk', label: `Press E — Talk to ${PORT_NAMES[who.spec.id]}`, target: who.spec.id };
      if (s) return { id: s.id.startsWith('fish') ? 'port_fish' : 'port_spot', label: s.label, target: s.id };
    }
    for (const vz of this.venueZones) {
      if (Math.hypot(this.playerPos.x - vz.pos.x, this.playerPos.z - vz.pos.z) < vz.radius) {
        return { id: 'venue', label: vz.label, venueId: vz.venueId };
      }
    }
    {
      const j = this.heist.doorAt(this.playerPos.x, this.playerPos.z);
      if (j) return { id: 'heist_door', label: `Press E — ${heistDef(j.id).name}${j.side ? ', side door' : ''}`, target: `${j.id}:${j.side ? 'side' : 'front'}` };
      const m = this.metroStop();
      if (m) return { id: 'metro', label: `Press E — Metro: ${m.name}`, target: m.id };
      const h = cityHallDoor();
      if (Math.hypot(this.playerPos.x - h.x, this.playerPos.z - h.z) < 4.4) return { id: 'cityhall', label: 'Press E — Enter City Hall' };
      const w = WAYS.find((q) => q.look !== 'none' && Math.hypot(this.playerPos.x - q.x, this.playerPos.z - q.z) < 2.8) ?? (Math.hypot(this.playerPos.x - WAYS[0].x, this.playerPos.z - WAYS[0].z) < 4.2 ? WAYS[0] : null);
      // A door is just a door until somebody has told you otherwise
      if (w && this.below.inside()) return { id: 'undercroft', label: this.below.ways().includes(w.id) ? 'Press E — Go down' : 'Press E — A red lamp. Try the door', target: w.id };
      if (w?.id === 'steel' && this.below.knock()) return { id: 'undercroft', label: 'Press E — Knock', target: 'steel' };
      const f = this.hide.near(this.playerPos.x, this.playerPos.z);
      if (f) return { id: 'front', label: this.frontLabel(f.key), target: f.key };
      if (Math.hypot(this.playerPos.x - GREYWATER.gate.x - 4, this.playerPos.z - GREYWATER.gate.z - 8) < 4) return { id: 'bus', label: 'Press E — Take the bus back to the city' };
    }
    for (const hz of this.homes.zones) {
      if (Math.hypot(this.playerPos.x - hz.pos.x, this.playerPos.z - hz.pos.z) < 6) {
        return { id: 'homes', label: `Press E — Enter ${hz.name}`, target: hz.id };
      }
    }
    for (const z of this.landmarkZones) {
      const dist = Math.hypot(this.playerPos.x - z.pos.x, this.playerPos.z - z.pos.z);
      if (dist < z.radius) {
        return { id: z.id, label: z.label };
      }
    }
    if (reach) return { id: 'car', label: reach.label };
    if (!this.crime.wanted.stars && this.beat?.officer(this.playerPos.x, this.playerPos.z)) return { id: 'talk', label: 'Press E — Talk to the officer', target: 'cop' };
    if (near) return { id: 'talk', label: `Press E — Talk to ${near.name || 'them'}`, target: 'ped' };
    return null;
  }

  // ---------- In and out of cars, and off your feet ----------
  private boarding!: Boarding;
  private leaf!: Leaf;
  private ignite = 0;
  /** Running, as opposed to being sat in. */
  public get engineOn(): boolean { return this.isDriving && this.ignite <= 0 && !this.carWrecked; }
  /** Somebody is after you, or you are in that much of a hurry anyway. */
  private get rushing(): boolean { return this.crime.wanted.stars > 0 || this.crime.pressed || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }
  public onSeat: (v: { own: boolean; name: string }) => void = () => {};
  /** The interact key at a car: walk round, open it, get in. Or get out. The street carries on. */
  public useCar(): void {
    if (this.boarding.on) { if (this.boarding.early) this.boarding.drop(); return; }
    if (this.sprawl || this.port.mode !== 'ashore' || this.air.flying) return;
    if (this.isDriving) return this.climbOut();
    if (this.shackled) { this.onTip('Your hands are cuffed', 'You cannot reach a door handle like this. Get out of sight and work them loose.'); return; }
    this.loose.letFall(this.me);
    const reach = this.carInReach();
    if (!reach) return;
    const v = this.claim(reach.kind);
    if (!v) return;
    const full = reach.kind === 'moving' || reach.kind === 'core', hot = !v.own && !full && !v.started, rush = this.rushing;
    if (full) (v.group.userData.car as CarRig).driver.visible = true;
    this.boarding.enter({ group: v.group, pos: v.pos, get yaw() { return v.yaw; } }, v.ride.kind, {
      rush, smash: reach.kind === 'parked',
      pull: full ? (x, z) => { (v.group.userData.car as CarRig).driver.visible = false; this.crime.ejectDriver(x, z, v.yaw + Math.PI / 2 + 0.25); this.addShake(0.05); } : undefined,
      done: () => {
        this.sitDown();
        const c = crankSecs(v.hp, hot, rush); this.ignite = full ? 0.12 : c.secs; v.started = true;
        if (!full) crank(v.ride.kind, c.fails, hot, c.secs); else crank(v.ride.kind, 0, false, 0.3);
        this.onSeat({ own: v.own, name: v.name });
      },
    });
  }
  private climbOut(): void {
    const v = this.cur, fast = Math.abs(this.heroCarSpeed), yaw = this.heroCarYaw, c = Math.cos(yaw), s = Math.sin(yaw), k = CAR_SCALE;
    const free = (lx: number, lz: number): boolean => { const x = v.pos.x + (c * lx + s * lz) * k, z = v.pos.z + (-s * lx + c * lz) * k; return !this.collidesAt(x, v.pos.y, z) && this.solids.floorAt(x, z, v.pos.y) !== null && !this.street.carContact(x, z, 0.3); };
    if (fast > 8.5 && free(2.3, -0.4)) { // out of a moving car
      this.isDriving = false; v.yaw = yaw; v.roll = this.heroCarSpeed; this.heroCarSpeed = 0; (v.group.userData.car as CarRig).driver.visible = false;
      this.playerPos.set(v.pos.x + c * 2.2, v.pos.y, v.pos.z - s * 2.2); this.playerYaw = yaw; this.playerGroup.visible = true;
      playSfx('car_open');
      this.flop({ by: 'thrown', yaw: yaw + 0.35, force: 1, dead: false, facing: yaw }, (Math.sin(yaw) * fast * Math.sign(v.roll || 1)) * 0.86 + c * 2.4, 0.9, (Math.cos(yaw) * fast * Math.sign(v.roll || 1)) * 0.86 - s * 2.4, 0.4, 'car');
      this.crime.onHurt(Math.min(34, (fast - 6) * 1.5), 'the road');
      return;
    }
    if (!free(1.6, -0.5) || !free(1.3, 0.1)) { this.toggleDriveCar(); playSfx('car_shut'); return; }
    v.yaw = yaw; v.hp = v.own ? v.hp : this.carHealthPct;
    this.isDriving = false; this.heroCarSpeed = 0; this.playerGroup.visible = true; this.playerYaw = yaw;
    (v.group.userData.car as CarRig).driver.visible = false; (v.group.userData.car as CarRig).brakes.visible = false;
    if (this.ignite <= 0) engineOff();
    this.ignite = 0;
    this.playerPos.copy(v.pos);
    this.boarding.leave({ group: v.group, pos: v.pos, yaw }, v.ride.kind, { rush: this.rushing, done: () => { this.playerPos.y = this.standY(this.playerPos.x, this.playerPos.z, v.pos.y); this.playerVelY = 0; } });
  }
  private boardFrame(dt: number): void {
    if (this.scenes.busy || this.jailed) { this.boarding.drop(); return; }
    if (this.boarding.early && this.boarding.stage === 'walk' && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some((q) => this.keys.has(q)) && !this.boardKeys) { this.boarding.drop(); return; } // changed your mind
    if (!['KeyW', 'KeyA', 'KeyS', 'KeyD'].some((q) => this.keys.has(q))) this.boardKeys = false;
    const yaw = this.boarding.step(dt, this.simTime);
    if (yaw === null) return;
    this.playerYaw += Math.atan2(Math.sin(yaw - this.playerYaw), Math.cos(yaw - this.playerYaw)) * this.ease(0.3);
    this.playerGroup.position.copy(this.playerPos); this.playerGroup.rotation.set(0, this.playerYaw, 0, 'YXZ'); this.playerGroup.visible = !this.hideMe;
    const y = this.playerPos.y; this.playerPos.y = Math.max(y, this.cur.pos.y); this.thirdPersonCam(0.14); this.playerPos.y = y;
  }
  private boardKeys = false;

  /** You, on the floor: how long so far, how long you stay there at least, and how far up again. */
  private sprawl: { t: number; stay: number; up: number; vx: number; vz: number; hit: boolean; doll: Doll | null; lying: Lying | null } | null = null;
  public get floored(): boolean { return !!this.sprawl; }
  private get me(): Human { return { group: this.playerGroup, leftArm: this.playerLA, rightArm: this.playerRA, leftLeg: this.playerLL, rightLeg: this.playerRL, body: this.playerBody, head: this.playerHead }; }
  /** The last thing that landed on you, in case it turns out to be the last thing. */
  private felt: { blow: Blow; at: number } | null = null;
  /** Off your feet, at this speed, because of that. `like` is what it looks like when it cannot be worked out live. */
  private flop(blow: Blow, vx: number, vy: number, vz: number, stay: number, like: Fall, lean = 0): void {
    this.boarding.drop(); this.loose.letFall(this.me); this.guns.ready = 0;
    this.playerGroup.updateWorldMatrix(true, true); this.guns.cling(this.me);
    this.playerGroup.position.copy(this.playerPos); this.playerGroup.rotation.set(lean, this.playerYaw, 0, 'YXZ');
    const doll = this.playerBody && this.playerHead ? this.bodies.drop(this.me, blow, vx, vy, vz, true) : null;
    if (!doll) fell(this.me, like);
    this.sprawl = { t: 0, stay, up: 0, vx, vz, hit: false, doll, lying: null };
    this.pace.x = this.pace.z = 0;
  }
  /** Back in one piece, however you got here. */
  private upright(): void {
    if (!this.sprawl) return;
    this.sprawl = null; this.bodies.release(this.me); unwind(this.me); if (this.playerBody) this.playerBody.position.set(0, 0, 0);
  }
  /** Knocked down by this, going this way. */
  private flatten(move: Move | 'car', yaw: number, stay = 0.7): void {
    if (this.sprawl || this.isDriving || this.swimming || this.scenes.busy || this.cine || !this.playerGroup.visible) return;
    const k = move === 'car' ? 5 : 1;
    this.flop({ by: move === 'shove' ? 'thrown' : 'blow', part: move === 'kick' || move === 'shove' ? 'body' : 'head', yaw, force: move === 'upper' || move === 'kick' ? 1.2 : 1, dead: false, facing: this.playerYaw }, this.pace.x * 0.6 + Math.sin(yaw) * k, 0, this.pace.z * 0.6 + Math.cos(yaw) * k, stay, 'back');
  }
  private sprawlFrame(dt: number, cam = true): void {
    const q = this.sprawl!, p = this.playerPos, me = this.me;
    q.t += dt;
    if (q.doll) {
      const d = q.doll, at = d.hips(this.hipAt), floor = this.interiorId ? 0.02 : this.solids.floorAt(at.x, at.z, at.y - 0.3, 0.5);
      p.set(at.x, floor ?? Math.min(at.y, SWIM_Y), at.z);
      this.playerGroup.position.copy(p); this.playerGroup.rotation.set(0, this.playerYaw, 0, 'YXZ'); d.write();
      fist(me.leftArm, 0.35); fist(me.rightArm, 0.25);
      if (floor === null && d.wet && at.y < -0.5 && !this.dying) { const y = at.y; this.upright(); p.y = Math.min(-0.3, y); this.grounded = false; this.playerVelY = 0; } // straight into the sea
      else if (!this.dying && !this.cine && ((d.settled && q.t > q.stay + 0.35) || q.t > 12)) {
        this.playerYaw = d.heading(); this.playerGroup.rotation.set(0, this.playerYaw, 0, 'YXZ'); d.write();
        q.lying = restPose(me); q.doll = null; this.bodies.release(me); q.up = 1e-4; this.playerVelY = 0; this.grounded = true;
      }
    } else if (q.lying) {
      q.up += dt / ((this.rushing ? 1.05 : 1.6) * (this.myHealth < 30 ? 1.35 : 1));
      if (q.up >= 1) this.upright(); else upFrom(me, q.up, q.lying);
      this.settle(dt, false);
    } else {
      const kind = this.playerGroup.userData.fell as { kind: Fall };
      unwind(me);
      if (!q.hit && q.t > 0.5) { q.hit = true; playSfx('thud'); this.addShake(0.1); }
      const nx = p.x + q.vx * dt, nz = p.z + q.vz * dt, hold = Math.pow(0.16, dt);
      if (!this.collidesAt(nx, p.y, p.z)) p.x = nx; else q.vx = 0;
      if (!this.collidesAt(p.x, p.y, nz)) p.z = nz; else q.vz = 0;
      q.vx *= hold; q.vz *= hold;
      if (q.t > fallSec(kind.kind) + q.stay && !this.cine && !this.dying) {
        if (!q.up) { const at = restAt(me, p.x, p.z, this.playerYaw); if (!this.collidesAt(at.x, p.y, at.z)) { p.x = at.x; p.z = at.z; } }
        q.up += dt / (this.rushing ? 0.95 : 1.4);
        if (q.up >= 1) this.upright();
      }
      if (this.sprawl) { if (q.up) getUp(me, q.up); else fall(me, q.t, 1); }
      this.settle(dt, false);
    }
    this.playerGroup.position.copy(p); this.playerGroup.rotation.set(0, this.playerYaw, 0, 'YXZ');
    this.sunk += ((this.sprawl?.doll ? THREE.MathUtils.clamp(1.15 - (this.hipAt.y - p.y), 0, 0.95) : 0) - this.sunk) * this.ease(0.08);
    if (cam) { this.playerGroup.visible = !this.hideMe || !!this.sprawl; this.thirdPersonCam(0.12); }
  }
  private hipAt = new THREE.Vector3();
  /** How far the view has sunk towards somebody on the ground. */
  private sunk = 0;
  /** How fast you are moving over the ground. */
  private pace = { x: 0, z: 0 };

  // ---------- The end of it ----------
  /** Going, going: how long so far, and what did it. */
  private dying: { t: number; why: Hurt; then: () => void; spin: number; len: number } | null = null;
  public get fading(): number { return this.dying ? Math.min(1, this.dying.t / 3) : 0; }
  /** How fast time is running for everybody. */
  private tempo = 1;
  /** Your legs go. The street carries on without you for a few seconds before anything else happens. */
  private collapse(why: Hurt, then: () => void, len = 4): void {
    const recent = this.felt && this.simTime - this.felt.at < 0.7 ? this.felt.blow : null, yaw = this.playerYaw;
    this.crime.truce = true;
    if (this.sprawl) { this.sprawl.doll?.die(); if (this.sprawl.lying) { this.upright(); this.flop({ by: 'fall', yaw, force: 1, dead: true, facing: yaw }, 0, 0, 0, 99, 'knees'); } }
    else {
      const b: Blow = recent ? { ...recent, dead: true } : { by: 'shot', part: 'body', yaw, force: 0.2, dead: true, facing: yaw };
      this.flop(b, this.pace.x, 0, this.pace.z, 99, 'knees');
    }
    this.dying = { t: 0, why, then, len, spin: Math.random() < 0.5 ? 1 : -1 };
  }
  private stepDying(dt: number): void {
    const d = this.dying;
    const slow = d ? (d.t < 0.12 ? 1 : d.t < 0.95 ? 0.36 : 0.82) : 1;
    this.tempo += (slow - this.tempo) * Math.min(1, dt * (d ? 9 : 3));
    if (!d) { if (this.tempo > 0.995) this.tempo = 1; return; }
    d.t += dt;
    if (d.t > 0.3) this.camYaw += d.spin * dt * 0.11; // the view drifts, as if nobody were holding it
    if (d.t > d.len) { this.dying = null; this.tempo = 1; this.crime.truce = false; d.then(); }
  }

  public toggleDriveCar(): boolean {
    if (this.port.mode !== 'ashore' || this.air.flying) return false;
    if (!this.isDriving && this.shackled) { this.onTip('Your hands are cuffed', 'Try a door handle with your teeth, or get out of sight and work them loose.'); return false; }
    if (this.isDriving) {
      this.isDriving = false;
      this.heroCarSpeed = 0;
      { // step out of whichever side is clear
        const cx = Math.cos(this.heroCarYaw), cz = -Math.sin(this.heroCarYaw), sx = Math.sin(this.heroCarYaw), sz = Math.cos(this.heroCarYaw);
        let at = [this.heroCarPos.x + cx * 1.9, this.heroCarPos.z + cz * 1.9];
        for (const [a, b] of [[1.75, 0], [-1.75, 0], [1.75, -2], [-1.75, -2], [0, -3.2], [0, 3.2]]) {
          const x = this.heroCarPos.x + cx * a + sx * b, z = this.heroCarPos.z + cz * a + sz * b;
          if (this.collidesAt(x, this.heroCarPos.y, z) || this.solids.floorAt(x, z, this.heroCarPos.y) === null || this.street.carContact(x, z, 0.3)) continue;
          at = [x, z];
          break;
        }
        this.playerPos.set(at[0], this.standY(at[0], at[1], this.heroCarPos.y), at[1]);
        this.playerVelY = 0;
      }
      this.playerGroup.visible = true;
      return false;
    }
    const reach = this.carInReach();
    if (!reach) return false;
    const v = this.claim(reach.kind);
    if (!v) return false;
    if (reach.kind === 'moving' || reach.kind === 'core') this.crime.ejectDriver(v.pos.x - Math.cos(v.yaw) * 1.9, v.pos.z + Math.sin(v.yaw) * 1.9);
    this.sitDown();
    this.ignite = 0;
    return true;
  }
  private sitDown(): void {
    this.isDriving = true;
    this.chaseYaw = this.heroCarYaw;
    this.lookRound = this.lookTilt = this.steerNow = this.skid = this.belted = this.carTilt = 0;
    this.kerbY = this.heroCarPos.y;
    this.playerGroup.visible = false;
    this.camYaw = this.heroCarYaw + Math.PI;
  }
  /** Settles which car you mean, and makes it the one you are using. */
  private claim(kind: NonNullable<ReturnType<CityWorld['carInReach']>>['kind']): Vehicle | null {
    const reach = { kind }, p = this.playerPos;
    if (reach.kind === 'own') this.useVehicle(this.ownCar);
    else if (reach.kind === 'taken') this.useVehicle(this.taken!);
    else if (reach.kind === 'left') { const v = this.leftNear()!; this.setTaken(v); this.useVehicle(v); }
    else if (reach.kind === 'target') this.useVehicle(this.targetCar!);
    else {
      let v: Vehicle | null = null;
      if (reach.kind === 'parked') {
        const t = this.street.takeParked(p.x, p.z, 3.5);
        if (t) v = this.makeTaken(t, { kind: t.suv ? 'suv' : 'sedan', color: t.color, livery: 'plain' });
      } else if (reach.kind === 'moving') {
        const t = this.traffic.take(p.x, p.z, 4.4);
        if (t) v = this.makeTaken(t, { kind: t.kind, color: t.color, livery: 'plain' });
      } else {
        const c = this.coreCarNear(4.4);
        if (c) {
          v = this.makeTaken({ x: c.posX, z: c.fixedZ, ry: c.group.rotation.y }, c.group.userData.look as CarLook);
          c.posX = c.dir > 0 ? c.minX : c.maxX;
        }
      }
      if (!v) return null;
      this.setTaken(v);
      this.useVehicle(v);
      this.crime.commit(reach.kind === 'parked' ? 'theft' : 'carjack');
    }
    return this.cur;
  }

  public getMinimapState(): MinimapState {
    const px = this.isDriving ? this.heroCarPos.x : this.playerPos.x;
    const pz = this.isDriving ? this.heroCarPos.z : this.playerPos.z;
    const pyaw = this.isDriving ? this.heroCarYaw : this.playerYaw;
    return {
      playerX: px,
      playerZ: pz,
      playerYaw: pyaw,
      carX: this.ownCar.pos.x,
      carZ: this.ownCar.pos.z,
      fuel: this.cur.fuel,
      carName: this.cur.own ? 'GT' : this.cur.target ? 'MARKED CAR' : rideWord(this.cur.ride).toUpperCase(),
      driving: this.isDriving,
      afloat: this.port.mode === 'ashore' ? null : this.port.mode,
      boatX: this.port.mine?.x,
      boatZ: this.port.mine?.z,
      knots: Math.round(Math.abs(this.port.vessel?.v ?? 0) * 1.94),
      flying: this.air.flying,
      planeX: this.air.mine?.f.x,
      planeZ: this.air.mine?.f.z,
      speedKmh: Math.round(Math.abs(this.heroCarSpeed) * 3.8),
      objX: this.objective?.x,
      objZ: this.objective?.z,
      gpsX: this.gpsBeacon.target?.x,
      gpsZ: this.gpsBeacon.target?.z,
    };
  }

  public setQuality(q: QualityPreset): void {
    this.quality = q;
    this.renderer.shadowMap.enabled = q !== 'Low';
    if (this.picture) this.picture.contact = this.picture.mirror = q === 'High';
    const sm = q === 'High' ? 2048 : 1024;
    for (const l of [this.sunLight, this.sunNear]) {
      l.shadow.mapSize.set(sm, sm);
      if (l.shadow.map) {
        l.shadow.map.dispose();
        (l.shadow as THREE.LightShadow).map = null;
      }
    }
    this.rungs = rungsFor(q, window.devicePixelRatio);
    let start = 1.25; // a sensible first guess; it sharpens by itself when there is room
    try { start = Number(localStorage.getItem(SHARP_KEY + q)) || start; } catch { /* storage can be unavailable */ }
    const at = this.rungs.findIndex((r) => r <= start + 0.001);
    this.smooth = new Smooth(this.rungs.length, at < 0 ? this.rungs.length - 1 : at);
    this.applyResolution();
    this.lights.setCount(q === 'Low' ? 2 : 10); // the same lamps for both, or every surface has to be prepared again on switching
  }

  public cycleReferenceShot(): CameraShot | null {
    this.activeShotIdx += 1;
    if (this.activeShotIdx >= REFERENCE_SHOTS.length) {
      this.activeShotIdx = -1;
      return null;
    }
    return REFERENCE_SHOTS[this.activeShotIdx];
  }

  public updateLightingForClockTime(clockTime: number): void {
    const t = ((clockTime % 24) + 24) % 24;
    const hour = sunTime(t, this.year.look), st = timeOfDay(hour);
    // The wide shadow only moves in big steps, so building shadows stay put instead of crawling as you walk
    const look = this.camera.getWorldDirection(new THREE.Vector3());
    const wx = this.focusX + look.x * 45, wz = this.focusZ + look.z * 45;
    if (Math.abs(wx - this.shadowX) > 14 || Math.abs(wz - this.shadowZ) > 14) {
      this.shadowX = Math.round(wx); this.shadowZ = Math.round(wz);
      this.shadowTick = 0;
    }
    this.sunLight.target.position.set(this.shadowX, 0, this.shadowZ);
    this.sunLight.position.set(this.shadowX + st.lightDir.x * 380, st.lightDir.y * 380, this.shadowZ + st.lightDir.z * 380);
    this.sunLight.target.updateMatrixWorld();
    {
      const nx = this.focusX + look.x * 5, nz = this.focusZ + look.z * 5;
      this.sunNear.target.position.set(nx, 0, nz);
      this.sunNear.position.set(nx + st.lightDir.x * 360, st.lightDir.y * 360, nz + st.lightDir.z * 360);
      this.sunNear.target.updateMatrixWorld();
    }
    this.skyDome.position.copy(this.camera.position);
    applySky(this.skyMat, st);
    this.skyMat.uniforms.uTime.value = this.simTime;
    const yl = this.interiorId ? null : this.year.look;
    if (yl) { st.sun.lerp(TINT.set('#ffc98a'), yl.leaf * 0.16 * (1 - st.night)); st.hemi.lerp(TINT.set('#cfe0f4'), yl.cold * 0.3 * (1 - st.night)); st.fog.lerp(TINT.set('#dfe7f0'), yl.cold * 0.22 * (1 - st.night)); }
    this.sunLight.color.copy(st.sun);
    this.sunLight.intensity = st.sunI;
    this.hemiLight.color.copy(st.hemi);
    this.hemiLight.groundColor.copy(st.ground);
    this.hemiLight.intensity = st.hemiI;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(st.fog);
    fog.density = st.dens;
    this.renderer.toneMappingExposure = st.exp;
    this.scene.environmentIntensity = st.env;
    WORLD_FX.uTime.value = this.simTime;
    WORLD_FX.uNight.value = st.night;
    WORLD_FX.uHour.value = hour;
    const wet = this.weatherLevel * (this.year.snowing ? 0.2 : 1);
    WORLD_FX.uWet.value = wet;
    WORLD_FX.uSnow.value = this.interiorId ? 0 : Math.min(1, this.year.lying * 1.5);
    WORLD_FX.uDamp.value = Math.max(dampness(t, wet), this.year.lying * 0.45);
    if (this.picture) {
      const p = this.camera.position.clone().addScaledVector(st.sunDir, 500).project(this.camera);
      const facing = look.dot(st.sunDir);
      const low = Math.max(0, 1 - st.sunDir.y * 1.5) * THREE.MathUtils.smoothstep(st.sunDir.y, -0.05, 0.05);
      this.picture.sun.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      this.picture.rayColor.copy(st.sun);
      this.picture.rays = this.interiorId ? 0 : THREE.MathUtils.smoothstep(facing, 0.25, 0.75) * low * 0.75 * (1 - this.weatherLevel);
      this.picture.glow = 0.3 + st.night * 0.16;
    }

    const targetEnv: 'golden' | 'day' | 'night' = st.night > 0.75 ? 'night' : (t > 16.6 || t < 7.4) ? 'golden' : 'day';
    if (this.activeEnvMode !== targetEnv) {
      this.activeEnvMode = targetEnv;
      this.scene.environment = targetEnv === 'golden' ? this.envGolden : targetEnv === 'night' ? this.envNight : this.envDay;
    }
    for (const wm of this.windowMaterials) wm.emissiveIntensity = st.win;
    for (const n of this.neon) n.m.color.copy(n.c).multiplyScalar(0.5 + st.night * 3.2);
    this.carLightMat?.color.setScalar(0.6 + st.night * 0.7);
    this.updateBeam(st.night);


  }

  private swimTilt = 0;
  private steerNow = 0;
  private chaseYaw = 0;
  private lookRound = 0;
  /** Over the roof (plus) or up from the road (minus), at the wheel. */
  private lookTilt = 0;
  private lookIdle = 9;
  private kerbY = 0;
  private sparkWait = 0;
  private skid = 0;
  private skidAt = new THREE.Vector3();
  private springs = new Springs();
  private carFx!: CarFx;
  /** How far down the accelerator is, 0 to 1. */
  public get pedal(): number { return this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0; }
  /** How hard the tyres are sliding, 0 to 1. */
  public get tyreSqueal(): number { return this.isDriving && Math.abs(this.heroCarSpeed) > 2 ? this.skid * (1 - this.weatherLevel * 0.6) : 0; }

  /** Feet on the ground: walk up kerbs and steps, drop off edges, jump, and swim once there is no ground. */
  private settle(dt: number, moving: boolean): void {
    const p = this.playerPos;
    const jump = this.keys.has('Space') && !this.impLocked && !this.frozen;
    let floor: number | null = 0.02;
    if (this.interiorId) {
      const d = this.interiors.get(this.interiorId);
      if (d) {
        const reach = this.grounded ? 0.18 : 0.25;
        let best = 0.02;
        for (const [ox, oz] of FEET) {
          const f = d.solids.floorAt(p.x + ox, p.z + oz, p.y, reach);
          if (f !== null && f > best && f < 3.4) best = f;
        }
        floor = best;
      }
    } else {
      // The highest thing under any part of the feet counts, so you do not slip into a gap or wobble on an edge
      const reach = this.swimming ? 0.7 - p.y : this.grounded ? STEP : 0.25;
      floor = null;
      for (const [ox, oz] of FEET) {
        const f = this.solids.floorAt(p.x + ox, p.z + oz, p.y, reach);
        if (f !== null && (floor === null || f > floor)) floor = f;
      }
    }
    if (!this.interiorId && p.z > SHORE_Z) { // never stuck underneath a hill
      const hill = this.solids.hill(p.x, p.z);
      if (hill !== null && hill > p.y + 1.1 && hill > 0) { p.y = floor = hill; this.playerVelY = 0; }
    }
    if (floor === null && p.y < 0.3) { // in the water
      if (!this.swimming) { this.swimming = true; playSfx('splash'); this.onSplash?.(p.x, p.z); }
      this.grounded = false;
      this.playerVelY = 0;
      const bob = Math.sin(this.simTime * 1.9) * 0.05;
      this.swimTilt += ((moving ? 1.22 : 0.12) - this.swimTilt) * this.ease(0.08);
      p.y += (SWIM_Y + this.swimTilt * 0.86 + bob - p.y) * this.ease(0.12);
      const t = this.simTime * (moving ? 5.2 : 2.4);
      if (moving) { // front crawl
        this.playerLA.rotation.x = -1.6 + Math.sin(t) * 1.5; this.playerRA.rotation.x = -1.6 - Math.sin(t) * 1.5;
        this.playerLL.rotation.x = Math.sin(t * 2) * 0.28; this.playerRL.rotation.x = -Math.sin(t * 2) * 0.28;
      } else { // treading water
        this.playerLA.rotation.x = -0.5 + Math.sin(t) * 0.3; this.playerRA.rotation.x = -0.5 - Math.sin(t) * 0.3;
        this.playerLL.rotation.x = Math.sin(t * 1.4) * 0.35; this.playerRL.rotation.x = -Math.sin(t * 1.4) * 0.35;
      }
      return;
    }
    const ground = floor ?? EARTH;
    if (this.swimming) { // hauled out onto the dock
      this.swimming = false;
      this.swimTilt = 0;
      p.y = ground;
      this.grounded = true;
      playSfx('splash');
    }
    if (jump && this.grounded && !this.mantle && !(this.leapt && !this.interiorId)) {
      this.leapt = true;
      if (!this.interiorId && !this.stage && !this.scenes.busy && !this.shackled && this.tryClimb()) return;
      this.playerVelY = 9.2; this.grounded = false; this.airborne = 0;
    }
    if (!jump) this.leapt = false;
    const drop = p.y - ground;
    if (this.grounded && drop < STEP) { // small steps up and down are smoothed, not snapped
      this.playerVelY = 0;
      p.y += (ground - p.y) * this.ease(Math.abs(drop) < 0.02 ? 1 : 0.34);
      return;
    }
    this.playerVelY -= 24 * dt; this.airborne += dt;
    if (jump && !this.leapt && this.playerVelY < 5 && !this.interiorId && !this.stage) { this.leapt = true; if (!this.shackled && this.tryClimb()) return; } // caught the edge on the way past
    p.y += this.playerVelY * dt;
    this.grounded = p.y <= ground;
    if (this.grounded) {
      const v = -this.playerVelY;
      p.y = ground; this.playerVelY = 0;
      this.landed(v);
    }
  }
  /** Feet meet ground at this speed: a dip of the knees, a roll, or neither. */
  private landed(v: number): void {
    this.airborne = 0;
    if (this.sprawl || this.heist?.live) { if (v > 6) playSfx('step'); return; }
    const run = Math.hypot(this.pace.x, this.pace.z), how = this.interiorId || this.stage ? (v > 13.2 ? 'fall' : 'step') : landing(v, run);
    if (how === 'fall') {
      this.flop({ by: 'fall', yaw: this.playerYaw, force: 1, dead: false, facing: this.playerYaw }, this.pace.x * 0.8, -Math.min(4, v * 0.18), this.pace.z * 0.8, v > 17 ? 1.1 : 0.15, v > 17 ? 'front' : 'knees');
      this.crime.onHurt(Math.min(60, (v - 12) * 5), 'the ground');
    } else if (how === 'roll') { this.tumble = 1e-4; this.playerYaw = Math.atan2(this.pace.x, this.pace.z); thump(0.3, 'soft', 1, 0); playSfx('cloth'); this.addShake(0.05); if (v > 13.2) this.crime.onHurt((v - 12) * 1.6, 'the ground'); }
    else if (how !== 'nothing') { this.dip = Math.max(this.dip, how === 'crouch' ? Math.min(1, v / 11) : 0.3); thump(Math.min(0.5, v / 26), 'soft', 1, 0); if (how === 'crouch') { this.pace.x *= 0.6; this.pace.z *= 0.6; } }
  }
  /** Weight in the legs after a drop, 0 to 1; how you are leaning; where you are in your stride. */
  private dip = 0; private leanF = 0; private leanS = 0; private phase = 0; private airborne = 0; private leapt = false;
  /** Knocked off your stride, and time since you last walked into somebody. */
  private reelT = 0; private shoulderT = 0;
  private footfall(sp: number, fast: boolean): void {
    const p = this.playerPos, land = p.z < LAND_Z && levelled(p.x, p.z).road > 8;
    stepOn(this.interiorId ? 'floor' : land ? 'grass' : p.z > SHORE_Z ? 'wood' : this.weatherLevel > 0.35 ? 'wet' : 'stone', Math.min(1, sp / 9.6));
    if (fast) this.addShake(0.006);
  }
  /** The parts of walking that are not legs: hips, shoulders, breath, and what falling feels like. */
  private carriage(me: Human, going: number, hurt: boolean, dt: number): void {
    this.dip = Math.max(0, this.dip - dt * 3.4);
    if (this.swimming || this.scenes.busy || this.stage || !me.body || !me.head) return;
    const k = Math.min(1, going / 6), armed = !!this.guns.gun && !this.polite, tired = 1 - this.stamina, breath = Math.sin(this.simTime * (1.7 + tired * 3.6));
    me.body.position.y -= Math.abs(Math.cos(this.phase)) * 0.035 * k;
    if (!armed) { me.body.rotation.y += Math.sin(this.phase) * 0.1 * k; me.head.rotation.y -= Math.sin(this.phase) * 0.08 * k; }
    me.body.rotation.x += breath * (0.008 + tired * 0.022) * (1 - k * 0.6) + (this.winded && going < 1 ? 0.3 : 0); // hands on knees
    if (this.winded && going < 1 && !armed) for (const [a, l] of [[me.leftArm, -0.28], [me.rightArm, -0.28]] as const) { a.rotation.x = -0.62; const q = a.userData.lower as THREE.Object3D | undefined; if (q) q.rotation.x = l; }
    if (this.dip > 0.01) for (const l of [me.leftLeg, me.rightLeg]) { l.rotation.x = l.rotation.x * (1 - this.dip * 0.6) - 0.85 * this.dip; const q = l.userData.lower as THREE.Object3D | undefined; if (q) q.rotation.x = q.rotation.x * (1 - this.dip * 0.5) + 1.45 * this.dip; }
    if (!this.grounded && this.airborne > 0.1 && !this.mantle) { // nothing underfoot
      const f = Math.min(1, (this.airborne - 0.1) * 5), fast = Math.min(1, Math.max(0, -this.playerVelY - 6) / 7), w = Math.sin(this.simTime * 13) * fast;
      const low = (m: THREE.Object3D, r: number): void => { const q = m.userData.lower as THREE.Object3D | undefined; if (q) q.rotation.x += (r - q.rotation.x) * f; };
      me.leftLeg.rotation.x += (-0.55 + w * 0.3 - me.leftLeg.rotation.x) * f; me.rightLeg.rotation.x += (0.12 - w * 0.3 - me.rightLeg.rotation.x) * f; low(me.leftLeg, 0.95); low(me.rightLeg, 0.6);
      if (!armed) { me.leftArm.rotation.x += (-0.5 - fast * 1.1 + w * 0.5 - me.leftArm.rotation.x) * f; me.rightArm.rotation.x += (-0.5 - fast * 1.1 - w * 0.5 - me.rightArm.rotation.x) * f; me.leftArm.rotation.z -= 0.55 * f; me.rightArm.rotation.z += 0.55 * f; low(me.leftArm, -0.6); low(me.rightArm, -0.6); }
    }
    if (hurt && this.grounded) limp(me, this.phase, 1, Math.min(1, (30 - this.myHealth) / 18) * (armed ? 0.5 : 1));
  }
  /** Head over heels and up again, 0 to 1. */
  private tumble = 0;
  private rolling(dt: number): void {
    const g = this.playerGroup, k = (this.tumble += dt / 0.62);
    if (k >= 1) { this.tumble = 0; this.dip = 0.5; return; }
    const q = k * k * (3 - 2 * k), a = q * Math.PI * 2, tuck = Math.sin(Math.min(1, k * 1.15) * Math.PI), hip = 0.95 - tuck * 0.52, me = this.me;
    for (const l of [me.leftLeg, me.rightLeg]) { l.rotation.x = -1.9 * tuck; const w = l.userData.lower as THREE.Object3D | undefined; if (w) w.rotation.x = 2.2 * tuck; }
    for (const l of [me.leftArm, me.rightArm]) { l.rotation.x = -1.3 * tuck; const w = l.userData.lower as THREE.Object3D | undefined; if (w) w.rotation.x = -1.5 * tuck; }
    if (me.body) me.body.rotation.x = 0.75 * tuck;
    if (me.head) me.head.rotation.x = 0.6 * tuck;
    // Turning about the hips, not the heels
    g.rotation.set(a, this.playerYaw, 0, 'YXZ');
    const back = -Math.sin(a) * 0.95;
    g.position.set(this.playerPos.x + Math.sin(this.playerYaw) * back, this.playerPos.y + hip - Math.cos(a) * 0.95, this.playerPos.z + Math.cos(this.playerYaw) * back);
  }

  // ---------- Over walls and up on to things ----------
  private mantle: { how: 'vault' | 'climb'; t: number; sec: number; fx: number; fy: number; fz: number; tx: number; ty: number; tz: number; top: number } | null = null;
  /** Is there something here worth getting over? Starts if so. */
  private tryClimb(): boolean {
    if (this.guns.aiming || this.sprawl || this.boarding.on || this.swimming || this.inJail) return false;
    const p = this.playerPos, yaw = this.playerYaw, S = Math.sin(yaw), C = Math.cos(yaw), low = p.y;
    const at = (d: number): number | null => { let best: number | null = null; for (const o of [-0.2, 0, 0.2]) { const f = this.solids.floorAt(p.x + S * d + C * o, p.z + C * d - S * o, low, 2.32); if (f !== null && (best === null || f > best)) best = f; } return best; };
    let near = -1, top = low;
    for (let d = 0.3; d <= 1.05; d += 0.12) { const f = at(d); if (f !== null && f > low + 0.45) { near = d; top = f; break; } }
    if (near < 0) return false;
    let deep = 0;
    for (; deep < 1.8; deep += 0.15) { const f = at(near + deep); if (f === null || f < top - 0.35) break; }
    const spot = (d: number, y: number): boolean => !this.collidesAt(p.x + S * d, y, p.z + C * d);
    const past = near + deep + 0.5, on = near + Math.min(0.45, Math.max(0.12, deep * 0.5)), way = scale(top - low, deep, spot(on, top), spot(past, low) && this.solids.floorAt(p.x + S * past, p.z + C * past, low) !== null && !this.collidesAt(p.x + S * (near + deep / 2), top - 0.05, p.z + C * (near + deep / 2)));
    if (!way) return false;
    const to = way === 'vault' ? past : on, tx = p.x + S * to, tz = p.z + C * to;
    this.mantle = { how: way, t: 0, sec: way === 'vault' ? (Math.hypot(this.pace.x, this.pace.z) > 6 ? 0.42 : 0.58) : 0.5 + (top - low) * 0.26, fx: p.x, fy: p.y, fz: p.z, tx, tz, ty: way === 'vault' ? this.solids.floorAt(tx, tz, low) ?? low : top, top };
    this.stamina = Math.max(0, this.stamina - (way === 'vault' ? 0.05 : 0.1));
    this.playerVelY = 0; this.grounded = true; playSfx('cloth');
    return true;
  }
  private climbing(dt: number): void {
    const m = this.mantle!, p = this.playerPos, k = Math.min(1, (m.t += dt / m.sec)), up = m.top - m.fy;
    const ease = (a: number, b: number): number => { const q = THREE.MathUtils.clamp((k - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
    if (m.how === 'vault') {
      const over = Math.sin(Math.min(1, k * 1.05) * Math.PI);
      p.set(m.fx + (m.tx - m.fx) * k, m.fy + (m.ty - m.fy) * k + over * Math.max(0.35, up - 0.42), m.fz + (m.tz - m.fz) * k);
    } else { const a = ease(0.12, 0.8), b = ease(0.55, 1); p.set(m.fx + (m.tx - m.fx) * b, m.fy + up * a, m.fz + (m.tz - m.fz) * b); }
    if (k >= 1) { this.mantle = null; this.grounded = true; this.playerVelY = 0; p.y = m.ty; this.dip = m.how === 'vault' ? 0.45 : 0.3; thump(0.2, 'soft', 1, 0); }
  }
  private climbPose(me: Human): void {
    const m = this.mantle!, k = m.t, s = Math.sin(k * Math.PI), low = (o: THREE.Object3D, r: number): void => { const q = o.userData.lower as THREE.Object3D | undefined; if (q) q.rotation.x = r; };
    if (m.how === 'vault') { // one hand down, legs through to the side
      me.leftArm.rotation.x = -0.9 * s; low(me.leftArm, -0.1); me.rightArm.rotation.x = -0.5 * s; me.rightArm.rotation.z = 0.8 * s; low(me.rightArm, -0.5);
      me.leftLeg.rotation.x = -1.35 * s; low(me.leftLeg, 0.7 * s); me.rightLeg.rotation.x = -1.05 * s; low(me.rightLeg, 1.1 * s);
      if (me.body) { me.body.rotation.x = 0.55 * s; me.body.rotation.z = -0.28 * s; }
    } else { // reach, pull, knee up, stand
      const reach = Math.min(1, k * 5) * (1 - Math.max(0, (k - 0.55) / 0.45)), knee = Math.max(0, Math.sin((k - 0.3) / 0.7 * Math.PI));
      me.leftArm.rotation.x = me.rightArm.rotation.x = -2.7 * reach + 0.2 * k; low(me.leftArm, -0.5 * s); low(me.rightArm, -0.5 * s);
      me.leftLeg.rotation.x = -1.6 * knee; low(me.leftLeg, 1.8 * knee); me.rightLeg.rotation.x = -0.35 * knee; low(me.rightLeg, 0.9 * knee);
      if (me.body) me.body.rotation.x = 0.35 * s;
    }
  }

  // ---------- Cars, from the other side of the bonnet ----------
  private nearCars: Hull[] = []; private honkT = 0;
  /** Cars are solid, heavy, and not all of them have seen you. */
  private mindTheTraffic(dt: number): void {
    if (this.mantle || this.sprawl || this.cine) return;
    const p = this.playerPos, list = this.nearCars;
    this.honkT = Math.max(0, this.honkT - dt);
    list.length = 0; this.hulls(p.x, p.z, 7, list);
    for (const c of list) {
      const t = CityWorld.touch(c, p.x, p.z, 0.3), tall = c.kind === 'box' ? 2.4 : 1.35, v = Math.hypot(c.vx, c.vz);
      if (!t) {
        // Close enough to feel the wind of it
        if (v > 9 && this.honkT <= 0 && Math.hypot(c.x - p.x, c.z - p.z) < 3.4) { this.honkT = 5; playAt('whoosh', 1, this.panOf(c.x, c.z)); this.fright = Math.min(1, this.fright + 0.35); this.addShake(0.05); }
        continue;
      }
      if (p.y > c.y + tall - 0.35) continue;
      const nx = p.x + t.x * Math.min(0.4, t.depth), nz = p.z + t.z * Math.min(0.4, t.depth);
      if (!this.collidesAt(nx, p.y, p.z)) p.x = nx;
      if (!this.collidesAt(p.x, p.y, nz)) p.z = nz;
      const into = c.vx * t.x + c.vz * t.z - Math.min(0, this.pace.x * t.x + this.pace.z * t.z) * 0.4;
      if (v < 1.2 || into < 2.4) continue;
      const cop = this.crime.cars.find((q) => q === c.id);
      if (cop) cop.speed *= 0.8; else if (typeof c.id === 'function') (c.id as () => void)();
      if (into < 4.2) { this.reelT = 0.5; this.pace.x += t.x * into * 0.7; this.pace.z += t.z * into * 0.7; this.dip = Math.max(this.dip, 0.5); thump(0.4, 'metal', 1, 0); this.crime.onHurt(carHurt(into), 'a car'); continue; }
      const yaw = Math.atan2(c.vx, c.vz), blow: Blow = { by: 'car', yaw, force: 1, dead: false, facing: this.playerYaw };
      this.felt = { blow, at: this.simTime };
      this.flop(blow, this.pace.x * 0.5, 0, this.pace.z * 0.5, 0.9, 'car');
      this.addShake(0.4); thump(Math.min(1, into / 14), 'metal', 1, 0); playSfx('horn');
      this.crime.onHurt(carHurt(into), 'a car');
      return;
    }
  }
  /** Somebody went into the sea. */
  public onSplash: ((x: number, z: number) => void) | null = null;

  /** Is something solid in the way here? Half-widths over 1 m mean a vehicle. */
  private collidesAt(x: number, y: number, z: number, halfW = 0.36): boolean {
    if (this.interiorId) {
      const d = this.interiors.get(this.interiorId);
      if (d) {
        const r = Math.min(halfW, 0.28);
        if (d.solids.blocked(x, z, y, r, 1.7, d.hard ? 0.3 : 0.14)) return true;
        const box = new THREE.Box3(
          new THREE.Vector3(x - r, y + (d.hard ? 0.3 : 0.14), z - r),
          new THREE.Vector3(x + r, y + 1.75, z + r)
        );
        for (const c of d.colliders) {
          if (box.intersectsBox(c)) return true;
        }
      }
      return false;
    }
    const car = halfW > 1;
    if (this.solids.blocked(x, z, y, car ? halfW * 0.95 : Math.min(halfW, 0.34), car ? 1.4 : 1.7, STEP)) return true;
    const box = new THREE.Box3(
      new THREE.Vector3(x - halfW, y + 0.18, z - halfW),
      new THREE.Vector3(x + halfW, y + 1.75, z + halfW)
    );
    for (const c of this.colliders) {
      if (box.intersectsBox(c) && !COARSE.has(c)) return true;
    }
    return false;
  }

  /** Height to stand at here, for people who are not the player. */
  private standY(x: number, z: number, from = 0.2): number {
    return this.solids.floorAt(x, z, from) ?? EARTH;
  }

  /** Nobody walks through anybody: how far to step aside for the person at (px, pz). */
  private personContact(x: number, z: number): { x: number; z: number } | null {
    let ox = 0, oz = 0;
    const add = (px: number, pz: number): void => {
      const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
      if (d < 0.62 && d > 1e-3) { ox += (dx / d) * (0.62 - d); oz += (dz / d) * (0.62 - d); }
    };
    this.street.eachPerson(add);
    for (const w of this.walkers) if (!w.away) add(w.group.position.x, w.group.position.z);
    return ox || oz ? { x: ox, z: oz } : null;
  }

  private hourNow = 12;
  public update(dt: number, clockTime: number): void {
    this.hourNow = clockTime;
    this.stepDying(Math.min(0.05, dt));
    const clampedDt = Math.min(0.05, dt) * this.tempo;
    this.frameDt = Math.max(0.001, clampedDt);
    this.simTime += clampedDt;
    this.focusX = this.isDriving ? this.heroCarPos.x : this.playerPos.x;
    this.focusZ = this.isDriving ? this.heroCarPos.z : this.playerPos.z;
    this.updateLightingForClockTime(clockTime);
    this.updateWeather(clampedDt);
    this.year.update(clampedDt, this.simTime, this.day, clockTime, this.weatherLevel, this.camera.position, !this.interiorId);
    this.stepLeft(clampedDt);
    this.bodies.step(clampedDt);
    this.senses(Math.min(0.05, dt));
    this.boarding.swing(clampedDt); this.leaf.step(clampedDt);
    this.talkCam(clampedDt);
    this.loose.step(clampedDt, 0.35 - this.camPitch, !this.isDriving && !this.cine && !this.guns.gun && !this.boarding.on);
    this.crashScene.setSmoke(this.heroCarPos, this.carHealthPct < 60 ? Math.min(1, (60 - this.carHealthPct) / 50) : 0);
    this.crashScene.setFirePos(this.heroCarPos);
    this.crashScene.update(clampedDt, this.simTime);
    this.updateObjective(this.simTime);
    this.roadFrame(clampedDt);
    this.megaUpdate?.(clampedDt, this.playerPos.x, this.playerPos.z);
    this.gpsBeacon.update(this.simTime, this.isDriving ? this.heroCarPos.x : this.playerPos.x, this.isDriving ? this.heroCarPos.z : this.playerPos.z);
    if (!this.interiorId && !this.isDriving) this.outside.copy(this.playerPos);
    this.traffic.obstacle.x = this.isDriving || !this.interiorId ? this.focusX : 1e6;
    this.traffic.obstacle.z = this.focusZ;
    if (this.scenes.busy) this.frozen = true;
    this.scenes.update(clampedDt); this.outWith?.();
    if (!this.cine && !this.frozen && !this.intro) { this.crime.update(clampedDt); this.hunters.update(clampedDt); this.beat?.update(clampedDt, !this.interiorId && !this.jailed && this.port.mode === 'ashore' && !this.air.flying); }
    this.folk.update(clampedDt, this.playerPos.x, this.playerPos.z, !this.interiorId);
    this.shady.update(clampedDt, this.camera.position, this.playerPos.x, this.playerPos.z, ((clockTime % 24) + 24) % 24, WORLD_FX.uNight.value, this.crime.wanted.stars > 0);
    this.port.update(clampedDt, this.camera.position, this.playerPos.x, this.playerPos.z, WORLD_FX.uNight.value, this.weatherLevel, this.frozen || this.impLocked || !!this.cine);
    this.out.update(clampedDt, this.camera.position, this.focusX, this.focusZ, WORLD_FX.uNight.value, (h, sw) => this.applyGait(h.leftArm, h.rightArm, h.leftLeg, h.rightLeg, sw));
    this.air.update(clampedDt, this.camera.position, this.weatherLevel, this.frozen || this.impLocked || !!this.cine);
    if (this.air.up) (this.scene.fog as THREE.FogExp2).density *= 1 - 0.5 * Math.min(1, this.playerPos.y / 160); // clearer air up high
    this.updateRobbery(clampedDt);
    this.updateGuns(clampedDt);
    this.services.facing = this.camYaw + Math.PI;
    this.services.update(clampedDt, this.traffic.clock(), this.focusX, this.focusZ, WORLD_FX.uNight.value);
    if (this.interiorId) {
      this.updateInterior(clampedDt);
      this.heist.update(clampedDt);
      const d = this.interiors.get(this.interiorId);
      this.sunLight.intensity = 0;
      this.hemiLight.intensity = d?.hemi ?? 0.4;
      if (d?.kind === 'heist') { this.hemiLight.color.set('#c6d0ea'); this.hemiLight.groundColor.set('#6d665c'); } // not whatever the sky outside is doing
      (this.scene.fog as THREE.FogExp2).density = 0;
      this.renderer.toneMappingExposure = 0.95;
      this.scene.environmentIntensity = 0;
      this.rainLines.visible = false;
    }
    for (const st of this.staff) {
      st.arm.rotation.x = -0.9 + Math.sin(this.simTime * 2.4 + st.phase) * 0.35;
      st.group.position.y = 0.32 + Math.abs(Math.sin(this.simTime * 1.2 + st.phase)) * 0.02;
    }
    if (this.policeTimer > 0 && this.policeCar) {
      this.policeTimer -= clampedDt;
      const on = Math.floor(this.simTime * 6) % 2 === 0;
      this.policeLights[0].color.set(on ? '#ff1e1e' : '#3a0505');
      this.policeLights[1].color.set(on ? '#0b1a55' : '#2a5bff');
      if (this.policeTimer <= 0) this.policeCar.visible = false;
    }

    if (this.intro) this.introCam(clampedDt);
    else if (this.activeShotIdx < 0) {
      if (this.cine) {
        this.updateCine(clampedDt);
      } else if (this.stage) {
        this.stageCam();
      } else if (this.port.mode !== 'ashore') {
        this.boatFrame(clampedDt);
      } else if (this.air.flying) {
        this.flightFrame(clampedDt);
      } else if (this.sprawl) {
        this.sprawlFrame(clampedDt);
      } else if (this.boarding.on) {
        this.boardFrame(clampedDt);
      } else if (this.isDriving) {
        // Arcade-smooth supercar driving physics!
        const lockedDrive = this.impLocked || this.frozen || this.carWrecked || this.ignite > 0 ? 0 : 1;
        if (this.ignite > 0) { this.ignite -= clampedDt; if (this.ignite <= 0) { this.springs.bump(0.35); this.addShake(0.03); } else if (Math.random() < 0.3) this.springs.bump(0.05); }
        const throttle = lockedDrive * (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
        const steerTo = (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) + (this.impTipsy > 20 && Math.abs(this.heroCarSpeed) > 3 ? Math.sin(this.simTime * 1.9) * this.impTipsy * 0.012 : 0);
        // Hands take a moment to turn a wheel, and less of it at speed
        this.steerNow += THREE.MathUtils.clamp(steerTo - this.steerNow, -1, 1) * this.ease(steerTo === 0 ? 0.24 : 0.17);
        const steer = this.cur.flat && Math.abs(this.heroCarSpeed) > 2 ? THREE.MathUtils.clamp(this.steerNow - 0.13 + Math.sin(this.simTime * 7) * 0.04, -1, 1) : Math.abs(this.steerNow) < 0.004 ? 0 : this.steerNow; // a flat drags it to the right
        const bent = Math.min(1, Math.abs(this.heroCarSpeed) / 9) * (this.cur.wear?.pull ?? 0); // knocked out of line, it wants to go its own way
        const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 1.45 : 1.0;
        const H = HANDLING[this.cur.ride.kind];
        this.burnFuel(Math.abs(this.heroCarSpeed) * clampedDt * boost);
        this.watchLights();
        const hand0 = this.keys.has('Space');
        this.steerCar(clampedDt, throttle, THREE.MathUtils.clamp(steer + bent * 0.3, -1, 1), hand0, boost);
        const { yF } = this.moveCar(clampedDt);
        if (!this.isDriving) return; // out through the front
        this.wheels(clampedDt);
        const spd0 = Math.abs(this.heroCarSpeed);
        if (spd0 > 1) this.wearOf(this.cur).road(clampedDt, spd0, this.heroCarPos.z < LAND_Z && levelled(this.heroCarPos.x, this.heroCarPos.z).road > 8, this.weatherLevel);
        this.heroCarGroup.position.copy(this.heroCarPos);
        this.heroCarGroup.rotation.set(this.carPitch, this.heroCarYaw, this.carTilt, 'YXZ');
        this.playerPos.copy(this.heroCarPos);
        const pace = Math.abs(this.heroCarSpeed), hand = this.keys.has('Space') && pace > 4;
        {
          const rig = this.heroCarGroup.userData.car as CarRig;
          const kerb = Math.abs(yF - this.kerbY);
          if (kerb > 0.05 && kerb < 0.6 && !this.aloft) this.springs.bump((yF > this.kerbY ? 0.5 : -0.4) * Math.min(1, pace / 10));
          this.kerbY = yF;
          this.springs.update(clampedDt, this.aloft ? 0 : this.gAcross * 0.62, this.aloft ? -0.2 : this.gAhead * 0.5, Math.min(0.05, pace * 0.0016));
          this.springs.apply(rig.shell);
          rig.drive.uSpin.value += hand ? 0 : (this.heroCarSpeed * clampedDt) / 0.35;
          rig.drive.uSteer.value = steer * (0.52 - Math.min(0.3, pace * 0.009));
          rig.brakes.visible = (throttle < 0 && this.heroCarSpeed > 1) || this.keys.has('Space');
          rig.driver.visible = true;
          // Rubber: locked wheels, a big slide, hard braking or flooring it from a standstill
          const skid = this.aloft ? 0 : Math.min(1, Math.max(hand ? 0.85 : 0, pace > 4 ? (this.tyres - 1.15) * 0.8 : 0, throttle < 0 && this.heroCarSpeed > 13 ? 0.7 : 0, this.spinning > 0.04 && pace > 0.5 ? 0.4 + this.spinning * 1.6 : 0));
          this.skid += (skid - this.skid) * this.ease(0.3);
          const cx = Math.cos(this.heroCarYaw), sx = Math.sin(this.heroCarYaw);
          for (const w of [0, 1] as const) {
            const o = w ? 0.94 : -0.94;
            this.carFx.slide(w, this.skidAt.set(this.heroCarPos.x + cx * o - sx * 1.62, this.heroCarPos.y + 0.045, this.heroCarPos.z - sx * o - cx * 1.62), this.skid, this.weatherLevel, clampedDt);
          }
        }

        this.lookIdle += clampedDt;
        if (this.lookIdle > 1.6 && !this.isDragging && pace > 2 && !this.driveBy) { this.lookRound *= 1 - this.ease(0.05); this.lookTilt *= 1 - this.ease(0.05); }
        const drift = Math.atan2(this.carSlip, Math.max(8, pace)) * 0.7;
        this.chaseYaw += Math.atan2(Math.sin(this.heroCarYaw + drift - this.chaseYaw), Math.cos(this.heroCarYaw + drift - this.chaseYaw)) * this.ease(0.105);
        this.camYaw = this.heroCarYaw + Math.PI + this.lookRound;
        this.sway += (THREE.MathUtils.clamp(this.gAhead, -1.6, 1.4) - this.sway) * this.ease(0.06);
        this.driveCam(pace);
        this.camera.rotateZ(-steer * Math.min(0.02, pace * 0.0007));
        const buzz = Math.max(0, pace - 26) * 0.00012 + this.shake * 0.05;
        if (buzz > 0) { this.camera.rotateX((Math.random() - 0.5) * buzz); this.camera.rotateY((Math.random() - 0.5) * buzz); }
        this.shake *= 1 - this.ease(0.12);
      } else {
        let moveF = 0;
        let moveR = 0;
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveR += 1;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveR -= 1;
        if ((moveF !== 0 || moveR !== 0) && this.impTipsy > 20) moveR += Math.sin(this.simTime * 2.3) * this.impTipsy * 0.012;
        if (this.impLocked || this.frozen || this.port.fishing || this.led || this.inJail?.heat === 'held') {
          moveF = 0;
          moveR = 0;
        }

        const isMoving = moveF !== 0 || moveR !== 0, hurt = this.myHealth < 30 && !this.interiorId;
        const sprinting = isMoving && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !this.winded && !this.heist.crouch;
        {
          const len = Math.hypot(moveF, moveR) || 1, speed = !isMoving ? 0 : (this.heist.crouch ? 0.45 : 1) * (this.swimming ? (sprinting ? 3.6 : 2.5) : sprinting ? 9.6 : 5.8) * (this.slowT > 0 ? 0.22 : 1) * (this.crime.punchAnim > 0 || this.heist.punchT > 0 || this.crime.blocking ? 0.35 : 1) * (this.guns.aiming ? 0.5 : 1) * this.load() * this.loose.pace * (hurt ? 0.74 : 1) * (this.reelT > 0 ? 0.4 : 1) * (this.patching ? 0.4 : 1);
          moveF *= speed / len; moveR *= speed / len;
          // Weight: a stride to get going, a stride to stop, and wet pavements are slippery
          const hold = this.interiorId ? 1.5 : this.swimming ? 0.25 : !this.grounded ? 0.14 : 1 - this.weatherLevel * 0.3, sinY = Math.sin(this.camYaw), cosY = Math.cos(this.camYaw);
          const g = carryOn(this.pace, -sinY * moveF + cosY * moveR, -cosY * moveF - sinY * moveR, clampedDt, hold);
          this.leanF += (THREE.MathUtils.clamp(g.ahead * 0.006, -0.16, 0.14) + (sprinting ? 0.1 : 0) - this.leanF) * this.ease(0.12);
          this.leanS += (THREE.MathUtils.clamp(g.across * -0.007, -0.17, 0.17) - this.leanS) * this.ease(0.1);
        }
        const going = Math.hypot(this.pace.x, this.pace.z);
        this.reelT = Math.max(0, this.reelT - clampedDt);
        if (this.mantle) this.climbing(clampedDt);
        else if (isMoving || going > 0.12) {
          const dx = this.pace.x * clampedDt, dz = this.pace.z * clampedDt, wasX = this.playerPos.x, wasZ = this.playerPos.z;

          const feet = this.swimming ? 0.1 : this.playerPos.y; // a swimmer can climb onto a dock, not through its side
          const wb = this.walkBounds();
          const clampX = (v: number) => Math.max(wb.minX, Math.min(wb.maxX, v));
          const clampZ = (v: number) => Math.max(wb.minZ, Math.min(wb.maxZ, v));
          const stuck = this.collidesAt(this.playerPos.x, feet, this.playerPos.z);
          const nextX = clampX(this.playerPos.x + dx);
          const nextZ = clampZ(this.playerPos.z + dz);
          if (!stuck) {
            if (!this.collidesAt(nextX, feet, this.playerPos.z)) this.playerPos.x = nextX;
            if (!this.collidesAt(this.playerPos.x, feet, nextZ)) this.playerPos.z = nextZ;
          } else {
            // Smart depenetration: allow movement only if it clears overlap, or gently push out along nearest free direction
            if (!this.collidesAt(nextX, feet, this.playerPos.z)) {
              this.playerPos.x = nextX;
            } else if (!this.collidesAt(this.playerPos.x, feet, nextZ)) {
              this.playerPos.z = nextZ;
            } else {
              let freed = false;
              const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707]];
              for (const dist of [0.18, 0.36, 0.65, 1.05]) {
                for (const [ux, uz] of dirs) {
                  const tx = clampX(this.playerPos.x + ux * dist);
                  const tz = clampZ(this.playerPos.z + uz * dist);
                  if (!this.collidesAt(tx, feet, tz)) {
                    this.playerPos.x = tx;
                    this.playerPos.z = tz;
                    freed = true;
                    break;
                  }
                }
                if (freed) break;
              }
            }
          }
          const solid = this.interiorId ? null : this.street.carContact(this.playerPos.x, this.playerPos.z, 0.25) ?? this.works?.contact(this.playerPos.x, this.playerPos.z, 0.3) ?? null;
          if (solid && this.playerPos.y < 1) { // step around parked cars, palms and posts
            this.playerPos.x += solid.x * solid.depth;
            this.playerPos.z += solid.z * solid.depth;
          }
          const jo = this.inJail && this.interiors.get('greywater')!.origin;
          const body = jo ? this.jail!.contact(this.playerPos.x - jo.x, this.playerPos.z - jo.z) : this.interiorId ? this.heist.contact(this.playerPos.x, this.playerPos.z) : this.personContact(this.playerPos.x, this.playerPos.z);
          if (body && !this.interiorId) this.crime.bump(this.playerPos.x, this.playerPos.z, sprinting);
          if (body && !this.collidesAt(this.playerPos.x + body.x, feet, this.playerPos.z + body.z)) { this.playerPos.x += body.x; this.playerPos.z += body.z; }
          // What the world would not let you do, you are no longer doing
          const gotX = (this.playerPos.x - wasX) / Math.max(1e-4, clampedDt), gotZ = (this.playerPos.z - wasZ) / Math.max(1e-4, clampedDt), lostX = Math.abs(this.pace.x) > 0.5 && Math.abs(gotX) < Math.abs(this.pace.x) * 0.25, lostZ = Math.abs(this.pace.z) > 0.5 && Math.abs(gotZ) < Math.abs(this.pace.z) * 0.25;
          const lost = Math.hypot(lostX ? this.pace.x : 0, lostZ ? this.pace.z : 0);
          if (lostX) this.pace.x *= 0.1;
          if (lostZ) this.pace.z *= 0.1;
          if (lost > 7.6 && this.grounded && !this.interiorId && this.reelT <= 0 && !this.scenes.busy) { this.reelT = 0.45; thump(0.45, 'soft', 1, 0); this.addShake(0.12); this.dip = Math.max(this.dip, 0.5); } // flat out into a wall
          if (body && !this.interiorId && going > 7 && this.shoulderT <= 0) { this.shoulderT = 0.8; this.pace.x *= 0.45; this.pace.z *= 0.45; thump(0.35, 'soft', 1, 0); this.addShake(0.05); }
          if (isMoving && this.crime.punchAnim <= 0 && this.heist.punchT <= 0 && !this.inJail?.swinging) {
            const to = Math.atan2(this.pace.x, this.pace.z) - this.playerYaw, by = Math.atan2(Math.sin(to), Math.cos(to));
            this.playerYaw += by * this.ease(this.grounded ? 0.27 : 0.08);
          }

          // Legs keep pace with the ground
          const was = Math.floor(this.phase / Math.PI);
          this.phase += stridePace(going) * clampedDt * (hurt ? 0.9 : 1);
          const swing = (this.stride = Math.sin(this.phase) * strideSwing(going));
          this.applyGait(this.playerLA, this.playerRA, this.playerLL, this.playerRL, swing);
          if (Math.floor(this.phase / Math.PI) !== was && going > 1 && !this.heist.crouch && this.grounded && !this.swimming) this.footfall(going, sprinting);
        } else if (this.ledWalk > 0) {
          this.ledWalk -= clampedDt;
          this.applyGait(this.playerLA, this.playerRA, this.playerLL, this.playerRL, (this.stride = Math.sin(this.simTime * 6.5) * 0.42));
        } else {
          this.applyGait(this.playerLA, this.playerRA, this.playerLL, this.playerRL, (this.stride = Math.abs(this.stride) < 0.01 ? 0 : this.stride * Math.pow(0.82, clampedDt * 60)));
        }

        {
          const run = isMoving && !this.winded && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
          this.stamina = Math.max(0, Math.min(1, this.stamina + clampedDt * (run ? -1 / 13 : isMoving ? 1 / 14 : 1 / 7)));
          if (this.stamina <= 0) this.winded = true;
          else if (this.stamina > 0.3) this.winded = false;
          this.slowT = Math.max(0, this.slowT - clampedDt);
          const me = { group: this.playerGroup, leftArm: this.playerLA, rightArm: this.playerRA, leftLeg: this.playerLL, rightLeg: this.playerRL, body: this.playerBody, head: this.playerHead };
          unwind(me);
          this.shoulderT = Math.max(0, this.shoulderT - clampedDt);
          this.carriage(me, going, hurt, clampedDt); this.patchFrame(clampedDt, me);
          if (this.heist.crouch) { // down behind the counter
            for (const l of [this.playerLL, this.playerRL]) { l.rotation.x = l.rotation.x * 0.6 - 0.95; const k = l.userData.lower as THREE.Object3D | undefined; if (k) k.rotation.x = k.rotation.x * 0.4 + 1.55; }
            this.playerLA.rotation.x -= 0.5; this.playerRA.rotation.x -= 0.5;
          }
          this.holding = false;
          if (!this.guns.gun || this.polite || this.digging) letGo(me);
          this.works?.dig(me, this.digging);
          if (this.digging) this.guns.ready = 0;
          else if (this.guns.gun && !this.polite) {
            const look = new THREE.Vector3();
            this.camera.getWorldDirection(look);
            const eyes = this.throughEyes;
            if (eyes || this.guns.aiming || this.guns.ready > 0) this.playerYaw = this.camYaw + Math.PI;
            if (eyes) { me.body?.position.set(0, 0, 0); me.body?.rotation.set(0, 0, 0); } // the arms hang from the eyes, not from a body that sways
            this.guns.eyes = eyes ? { yaw: this.camYaw, run: isMoving && this.stance.running, going, width: this.camera.aspect } : null;
            this.holding = true;
            this.guns.hold(me, clampedDt, eyes ? -this.camPitch : Math.asin(THREE.MathUtils.clamp(look.y, -1, 1)), this.stride);
          } else if (this.heist.punchT > 0) throwIt(me, 'cross', 1 - this.heist.punchT / 0.3, this.simTime);
          else if (this.inJail && this.fightPose(me, isMoving || this.ledWalk > 0, this.inJail)) { /* fists up, or arms up your back */ }
          else if (this.mantle) this.climbPose(me);
          else if (!this.interiorId && !this.swimming && this.fightPose(me, isMoving)) { /* fists up */ }
          else if (this.port.fishing) { this.playerYaw = this.camYaw + Math.PI; pose(me, 0, false); me.leftArm.rotation.x = -0.75; me.rightArm.rotation.x = -0.85; for (const a of [me.leftArm, me.rightArm]) { const l = a.userData.lower as THREE.Object3D | undefined; if (l) l.rotation.x = -0.8; } }
        }

        if (this.loose.held && (this.guns.gun || this.swimming || this.scenes.busy)) this.loose.letFall(this.me);
        this.loose.pose(this.me, clampedDt);
        if (!this.shackled) this.handsUp(clampedDt, isMoving);
        this.runCuffed(clampedDt, isMoving);
        if (!this.mantle) this.settle(clampedDt, isMoving);
        this.playerGroup.position.copy(this.playerPos);
        if (this.heist.crouch) this.playerGroup.position.y -= 0.3;
        const free = !this.swimming && !this.heist.crouch && !this.scenes.busy && !this.stage;
        if (free) this.playerGroup.position.y -= this.dip * 0.3;
        this.playerGroup.rotation.set(this.swimming ? this.swimTilt : this.heist.crouch ? 0.16 : free ? this.leanF + this.dip * 0.2 : 0, this.playerYaw - this.guns.twist, free ? this.leanS : 0, 'YXZ');
        if (this.tumble > 0) this.rolling(clampedDt);
        if (!this.interiorId && !this.swimming && !this.scenes.busy && this.port.mode === 'ashore') this.mindTheTraffic(clampedDt);
        if (this.scenes.busy) this.scenes.pose(clampedDt); else if (this.scenes.bust.worn) this.scenes.bust.drag(this.me);
        this.footCam();
      }
    } else {
      const shot = REFERENCE_SHOTS[this.activeShotIdx];
      this.playerGroup.visible = false;
      this.camera.position.lerp(shot.pos, 0.15);
      this.camera.lookAt(shot.lookAt);
    }

    this.handsBack();
    if (this.impTipsy > 20) this.camera.rotateZ(Math.sin(this.simTime * 0.9) * this.impTipsy * 0.0008);
    this.updateTrafficLights();
    this.carFx.update(clampedDt, this.camera);
    if (!this.isDriving) {
      const rig = this.heroCarGroup.userData.car as CarRig;
      rig.driver.visible = rig.brakes.visible = false;
      this.springs.update(clampedDt, 0, 0, 0);
      this.springs.apply(rig.shell);
    }

    // Traffic
    const redLight = this.simTime % 20 > 14;
    for (const car of this.cars) {
      let stop = false;
      if (car.y < 1 && redLight) {
        if (car.dir > 0 && car.posX > -42 && car.posX < -32) stop = true;
        else if (car.dir < 0 && car.posX < 46 && car.posX > 36) stop = true;
      }
      const at = car.z ?? car.fixedZ;
      let pace = 1;
      if (car.y < 1) {
        let over = 0, tight = false;
        for (const q of this.traffic.sites()) {
          const how = q && q.line === 0 ? squeezed(q, false, car.fixedZ) : null, a = q ? (car.posX - q.x) * car.dir : 0;
          if (!q || !how || a < -78 || a > 34) continue;
          tight = true;
          if (how === 'shut') over = (q.other - q.lane) * swerve(a);
        }
        if (!over) for (const b of this.traffic.blocks()) { // somebody has stopped in the lane: go round
          const lat = b.z - car.fixedZ, a = (b.x - car.posX) * car.dir, half = car.half ?? 0;
          if (Math.abs(lat) > 2.5 || a < -9 - half || a > 24 + half) continue;
          over = -(lat < 0 ? -1 : 1) * (3.1 - Math.abs(lat)) * THREE.MathUtils.smoothstep(a > 7 + half ? 24 + half - a : a < -4 - half ? (a + 9 + half) * 3.4 : 17, 0, 17);
          tight = true;
        }
        car.z = car.fixedZ + over;
        let gap = 99; // whoever is in front
        for (const o of this.cars) { if (o === car || o.y >= 1 || o.dir !== car.dir) continue; const d = (o.posX - car.posX) * car.dir; if (d <= 0 || d > 40 || (Math.abs((o.z ?? o.fixedZ) - at) > 2 && !(tight && Math.abs(o.fixedZ - car.fixedZ) < 4))) continue; gap = Math.min(gap, d - (o.half ?? 0) - (car.half ?? 0) - 7.6); }
        pace = THREE.MathUtils.clamp(gap / 9, 0, 1) * (tight ? 0.62 : 1);
      }
      let brake = 2.4;
      const you = (this.focusX - car.posX) * car.dir - (car.half ? car.half + 1.4 : 2.7); // it needs room to stop for you, like any other car
      if (car.y < 1 && Math.abs(at - this.focusZ) < 2.3 && you > -0.5 && you < 30) {
        const can = Math.sqrt(Math.max(0, 14 * (you - 3))) / car.speed;
        if (can < pace) { pace = can < 0.06 ? 0.02 : can; brake = 12 / car.speed; if (can < 0.7 && can < (car.v ?? 1) - 0.25 && this.honkT <= 0) { this.honkT = 4; this.traffic.horn(car.posX, at); } }
      }
      if (car.held) { car.held = Math.max(0, car.held - clampedDt); pace = 0; brake = 12 / car.speed; }
      if (!stop) {
        car.v = (car.v ?? 1) + THREE.MathUtils.clamp(pace - (car.v ?? 1), -brake * clampedDt, 0.5 * clampedDt);
        if (pace <= 0 && !car.held) car.v = 0;
        car.posX += car.dir * car.speed * car.v * clampedDt;
        if (car.dir > 0 && car.posX > car.maxX) car.posX = car.minX;
        else if (car.dir < 0 && car.posX < car.minX) car.posX = car.maxX;
      }
      const rig = car.group.userData.car as CarRig | undefined; // the bus has none
      if (rig) rig.drive.uSpin.value = (car.posX * car.dir) / 0.35;
      car.group.position.set(car.posX, car.y, car.z ?? car.fixedZ);
      car.group.rotation.y = car.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }

    // Pedestrians
    for (const w of this.walkers) {
      if (w.away) {
        w.away -= clampedDt;
        if (w.away > 0) continue;
        w.away = 0;
        w.group.visible = true;
      }
      if (w.panic) w.panic = Math.max(0, w.panic - clampedDt);
      const wd = Math.abs(w.pos.x - this.focusX) + Math.abs(w.pos.z - this.focusZ);
      w.group.visible = wd < 105 && !this.interiorId;
      const target = w.waypoints[w.currentIdx];
      const delta = target.clone().sub(w.pos);
      if (delta.length() < 0.8) {
        w.currentIdx = (w.currentIdx + 1) % w.waypoints.length;
      } else {
        const dir = delta.normalize();
        let waiting = false;
        let mult = w.panic ? 2.1 : 1;
        if (w.isCrosswalk) {
          const absZ = Math.abs(w.pos.z);
          const headingIntoRoad = Math.abs(target.z) < 13.5 || w.pos.z * target.z < 0;
          if (absZ >= 14.0 && absZ <= 18.0 && headingIntoRoad && !redLight) waiting = true;
          else if (absZ < 14.0) mult = 1.35;
        }
        if (!waiting) w.pos.addScaledVector(dir, w.speed * mult * clampedDt);
        if (!w.group.visible) continue;
        w.side = sideStep(w.pos.x, w.pos.z, dir.x, dir.z, this.focusX, this.focusZ, w.side ?? 0, clampedDt);
        w.group.position.set(w.pos.x + dir.z * w.side, 0, w.pos.z - dir.x * w.side);
        w.group.position.y = this.standY(w.group.position.x, w.group.position.z, 0.32);
        w.group.rotation.y = Math.atan2(dir.x, dir.z);
        const swing = waiting ? 0 : Math.sin(this.simTime * 7 + w.phase) * 0.42;
        this.applyGait(w.leftArm, w.rightArm, w.leftLeg, w.rightLeg, swing);
      }
    }

    // Drones
    for (const dr of this.drones) {
      const a = this.simTime * dr.speed + dr.phase;
      dr.group.position.set(
        dr.center.x + Math.cos(a) * dr.rx,
        dr.center.y + Math.sin(a * 2) * 1.4,
        dr.center.z + Math.sin(a) * dr.rz
      );
      dr.group.rotation.y = -a;
    }

    this.cafe.update();

    // Per-frame extras: film grain clock, LED ticker, blinking beacons, river drift, boats
    this.updateTicker(clampedDt);
    const blinkOn = Math.sin(this.simTime * 3.2) > 0.1;
    for (const b of this.blinkers) b.visible = blinkOn;
    if (this.waterTex) {
      this.waterTex.offset.x += clampedDt * 0.004;
      this.waterTex.offset.y += clampedDt * 0.0015;
    }
    this.vice.update(this.simTime, clampedDt, WORLD_FX.uNight.value, this.isDriving, this.weatherLevel, this.quality === 'High');
    this.lights.update(clampedDt, this.interiorId ? this.playerPos : this.camera.position, WORLD_FX.uNight.value, this.interiorId ? this.interiorLights.get(this.interiorId) ?? [] : null);
    // The sharp shadow by the player is redrawn every frame; the wide one now and then
    this.sunNear.shadow.autoUpdate = !this.interiorId;
    this.sunLight.shadow.needsUpdate = !this.interiorId && this.shadowTick++ % 5 === 0;
    this.renderStill();
  }
}
