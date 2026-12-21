import * as THREE from 'three';

/** A glowing beam, ground ring and ground route line toward a target. */
export class Beacon {
  private group = new THREE.Group();
  private ring: THREE.Mesh;
  private line: THREE.Line;
  public target: { x: number; z: number; label: string } | null = null;

  constructor(scene: THREE.Scene, color: string) {
    const add = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 70, 18, 1, true), add);
    beam.position.y = 35;
    this.group.add(beam);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.9, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.5;
    this.group.add(this.ring);
    this.group.visible = false;
    scene.add(this.group);
    const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75, depthTest: false }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    scene.add(this.line);
  }

  public set(t: { x: number; z: number; label: string } | null): void {
    this.target = t;
    this.group.visible = !!t;
    this.line.visible = !!t;
    if (t) this.group.position.set(t.x, 0, t.z);
  }

  public update(t: number, px: number, pz: number): void {
    if (!this.target) return;
    this.ring.scale.setScalar(1 + Math.sin(t * 3) * 0.07);
    const pos = this.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, px, 0.6, pz);
    pos.setXYZ(1, this.target.x, 0.6, this.target.z);
    pos.needsUpdate = true;
  }
}
