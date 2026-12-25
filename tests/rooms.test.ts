import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { InteriorDef, Person } from '../src/world/interiors';
import { fakeCanvas, flicker, floating, pieces, type Piece } from './rooms';

fakeCanvas();
const { buildInterior } = await import('../src/world/interiors');
const { BLACK, WINGS, buildBlackmere, buildPrison, buildUndercroft } = await import('../src/world/halls');

const { buildDownside } = await import('../src/world/downside');
const { buildNinth } = await import('../src/world/ninth');

const O = new THREE.Vector3(2000, 0, 0);
const mk = (): Person => ({ group: new THREE.Group(), leftArm: new THREE.Object3D(), rightArm: new THREE.Object3D(), leftLeg: new THREE.Object3D(), rightLeg: new THREE.Object3D() });
const KINDS = ['pub', 'restaurant', 'fastfood', 'store', 'clinic', 'hotel', 'cityhall', 'debate', 'interview', 'boardroom', 'court', 'jail'];
const rooms: [string, () => InteriorDef][] = [
  ['Blackmere', () => buildBlackmere('b', 'b', O, mk)], ['Greywater', () => buildPrison('g', 'g', O, mk)], ['the Undercroft', () => buildUndercroft('u', 'u', O, mk)], ['Downside', () => buildDownside('d', 'd', O, mk)], ['the ninth floor', () => buildNinth('n', 'n', O, mk)],
  ...KINDS.map((k): [string, () => InteriorDef] => [k, () => buildInterior(k, k, k, '#38bdf8', O, mk, new THREE.Texture())]),
  ...['Shelter', 'Estate'].flatMap((t) => [0, 1, 2, 3].map((l): [string, () => InteriorDef] => [`a home (${t}, level ${l})`, () => buildInterior('h', 'home', 'h', '#38bdf8', O, mk, null, l, t)])),
];
const show = (p: Piece): string => { const s = p.box.getSize(new THREE.Vector3()), c = p.box.getCenter(new THREE.Vector3()); return `#${p.hex} ${s.toArray().map((n) => n.toFixed(2)).join('x')} at ${c.toArray().map((n) => n.toFixed(2)).join(',')}`; };
const taken = (d: InteriorDef): Piece[] => pieces(d.group, new Set([...d.cast.map((q) => q.group), ...d.npcs.map((q) => q.person.group)]));

describe('rooms hold together', () => {
  it.each(rooms)('%s has nothing hanging in mid-air, and no two colours fighting over one surface', (_, build) => {
    const all = taken(build());
    expect(floating(all).filter((g) => g.gap > 0.06).map((g) => `${g.gap.toFixed(2)} away: ${show(g.bits[0])}`)).toEqual([]);
    const room = new THREE.Box3(); for (const p of all) room.union(p.box);
    const roof = room.max.y - 0.6, hidden = (q: { a: Piece; at: string }): boolean => { const [side, k] = q.at.split(' ') as ['min' | 'max', 'x' | 'y' | 'z'], v = q.a.box[side][k]; return k === 'y' ? v > roof : Math.abs(v - room[side][k]) < 0.6; };
    expect(flicker(all, 0.05).filter((q) => !hidden(q)).map((q) => `${q.area.toFixed(2)} m2, ${q.at}: ${show(q.a)} and ${show(q.b)}`)).toEqual([]);
  });

  it('every cell has a wall at the back of it that you cannot walk or see past', () => {
    const black = buildBlackmere('b', 'b', O, mk), grey = buildPrison('g', 'g', O, mk);
    const shut = (d: InteriorDef, x: number, z: number): void => {
      expect(d.solids.blocked(O.x + x, z, 0.02, 0.28, 1.7, 0.14), `${d.id} ${x},${z}`).toBe(true);
      expect(d.colliders.some((c) => c.containsPoint(new THREE.Vector3(O.x + x, 1.5, z))), `${d.id} camera ${x},${z}`).toBe(true);
    };
    for (let i = 0; i < 5; i++) shut(black, -16.3 + i * 5.4, 11.4);
    shut(black, 17.9, 11.4);
    for (let i = 0; i < 10; i++) shut(grey, -28 + (i + 0.5) * 4.2, 19.7);
    // Nobody is ever let as far as the wall by the room and then stuck inside it
    for (const [d, b] of [[black, BLACK.cell], [black, BLACK.row], [grey, WINGS.cell], [grey, WINGS.max]] as const) {
      const z = b.maxZ - 0.28;
      expect(d.colliders.some((c) => c.containsPoint(new THREE.Vector3(O.x + (b.minX + b.maxX) / 2, 1.5, z)))).toBe(false);
    }
  });
});
