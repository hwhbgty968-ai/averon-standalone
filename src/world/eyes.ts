import * as THREE from 'three';

// Your own hands, and what is in them, as you see them yourself. It is the same body and the same gun everybody else sees,
// in the same light, but only the arms are drawn, always in front of the world, and near enough to touch the lens.

/** The hands are drawn as if through one lens, however far in the view is zoomed. */
const LENS = Math.tan((50 * Math.PI) / 360);
/** Where the eyes are, from the feet: the body hangs from here and turns with the view. */
export const EYES = new THREE.Vector3(0, 1.6, 0.05);

const pull = { value: 1 };
type Was = { mat: THREE.Material | THREE.Material[]; cast: boolean; mask: number; cull: boolean };

const made = new Map<string, THREE.Material>();
/** The same material, drawn close up. `arms`: leave out everything that is not an arm. */
function closeUp(m: THREE.Material, arms: boolean): THREE.Material {
  const id = `${m.uuid}|${arms}`, had = made.get(id);
  if (had) return had;
  const c = m.clone(), before = m.onBeforeCompile, key = m.customProgramCacheKey();
  c.defines = { ...m.defines };
  if (!arms && 'roughness' in c) (c as THREE.MeshStandardMaterial).roughness = Math.max(0.58, (c as THREE.MeshStandardMaterial).roughness); // a lamp overhead must not blind you off your own sights
  c.customProgramCacheKey = () => `${key}|close${arms ? '-arms' : ''}`;
  c.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.uPull = pull;
    // Depth runs over a sliver in front of everything else, so a gun never pokes into the wall you stand against
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uPull;${arms ? ' varying float vArm;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        gl_Position.xy *= uPull; gl_Position.z = -gl_Position.w + .02 * (gl_Position.w - .03);
        ${arms ? 'vec4 ai = skinIndex; vArm = dot(skinWeight, step(.5, ai) * step(ai, vec4(4.5)) + step(9.5, ai));' : ''}`);
    if (arms) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vArm;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vArm < .5) discard;');
  };
  made.set(id, c);
  return c;
}

/** Swaps somebody's body over to how they see it, and back. */
export class OwnHands {
  private was = new Map<THREE.Mesh, Was>();
  get on(): boolean { return this.was.size > 0; }

  /** Call every frame it is wanted: clothes and level of detail can change underneath. */
  show(body: THREE.Object3D, gun: THREE.Object3D, camera: THREE.PerspectiveCamera): void {
    pull.value = Math.tan((camera.fov * Math.PI) / 360) / LENS;
    const go = (o: THREE.Object3D, held: boolean): void => {
      held ||= o === gun;
      const m = o as THREE.Mesh;
      if (m.isMesh && !this.was.has(m)) {
        this.was.set(m, { mat: m.material, cast: m.castShadow, mask: m.layers.mask, cull: m.frustumCulled });
        m.castShadow = m.frustumCulled = false;
        if (held || (m as THREE.SkinnedMesh).isSkinnedMesh) m.material = Array.isArray(m.material) ? m.material.map((q) => closeUp(q, !held)) : closeUp(m.material, !held);
        else m.layers.mask = 0; // what is on your back or your hip
      }
      for (const c of o.children) go(c, held);
    };
    go(body, false);
  }

  hide(): void {
    if (!this.was.size) return;
    for (const [m, w] of this.was) { m.material = w.mat; m.castShadow = w.cast; m.layers.mask = w.mask; m.frustumCulled = w.cull; }
    this.was.clear();
  }
}

/** Where something held close up seems to be in the world: flashes and tracers have to start at the barrel you can see. */
export function seems(at: THREE.Vector3, camera: THREE.PerspectiveCamera): THREE.Vector3 {
  camera.worldToLocal(at); at.x *= pull.value; at.y *= pull.value;
  return camera.localToWorld(at);
}
