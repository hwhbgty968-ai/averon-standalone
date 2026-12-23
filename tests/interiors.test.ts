import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildInterior, type Person } from '../src/world/interiors';
import { getTalkTree } from '../src/systems/dialogue';
import { STEPS, currentStep, newStory } from '../src/systems/stories';

function dummyPerson(): Person {
  return {
    group: new THREE.Group(),
    leftArm: new THREE.Object3D(),
    rightArm: new THREE.Object3D(),
    leftLeg: new THREE.Object3D(),
    rightLeg: new THREE.Object3D(),
  };
}

describe('Interiors — solid collisions, sealed walls, Marco in the pub & 24/7 Mart', () => {
  const origin = new THREE.Vector3(2000, 0, 0);

  it('spawns cleanly in every interior kind without overlapping solid geometry', () => {
    const kinds = ['pub', 'restaurant', 'fastfood', 'store', 'clinic', 'hotel', 'home', 'underworld', 'cityhall', 'jail'];
    for (const kind of kinds) {
      const def = buildInterior(`test_${kind}`, kind, kind.toUpperCase(), '#38bdf8', origin, dummyPerson, null, 3, 'Estate');
      const blockedAtSpawn = def.solids.blocked(def.spawn.x, def.spawn.z, 0.02, 0.28, 1.7, 0.14);
      expect(blockedAtSpawn, `${kind} spawn must not be blocked`).toBe(false);
    }
  });

  it('jail cell dividing walls are sealed flush to back wall and ceiling with zero invisible wall inside cell 0', () => {
    const jail = buildInterior('police_station', 'jail', 'AVERON Police', '#2563eb', origin, dummyPerson, null);
    // Dividing walls at x = -3.66 and x = +3.66 must be solid from z = 3.0 all the way to back wall z = 8.0 (including old gap at z = 7.8!)
    for (const dx of [-3.66, 3.66]) {
      for (const z of [3.2, 5.5, 7.8]) {
        expect(jail.solids.blocked(origin.x + dx, origin.z + z, 0.02, 0.2, 1.7, 0.14), `divider wall at x=${dx} z=${z} must be solid`).toBe(true);
        // Also sealed at upper height (y = 3.8 above old 3.4m cutoff)
        expect(jail.solids.blocked(origin.x + dx, origin.z + z, 3.6, 0.2, 1.2, 0.14), `divider wall upper section at x=${dx} z=${z} must be sealed`).toBe(true);
      }
    }
    // Cell front bars at z = 3.0 must block walking and jumping through
    expect(jail.solids.blocked(origin.x - 7.33, origin.z + 3.0, 0.02, 0.28, 1.7, 0.14)).toBe(true);
    // Cell 0 bounds must reach close to the real right divider (-3.66), eliminating the old -4.6 invisible wall!
    expect(jail.cell).toBeDefined();
    expect(jail.cell!.maxX).toBeGreaterThan(origin.x - 4.2);
    expect(jail.cell!.maxZ).toBeGreaterThan(origin.z + 7.5);
    // Jail spawn center (-7.33, 5.1) is clear
    expect(jail.solids.blocked(origin.x - 7.33, origin.z + 5.1, 0.02, 0.28, 1.7, 0.14)).toBe(false);
    // Toilet, bunk and cell bench must all block floor walking (cannot stand inside them!)
    expect(jail.solids.blocked(origin.x - 7.33 + 2.3, origin.z + 7.45, 0.02, 0.28, 1.7, 0.14)).toBe(true);
    expect(jail.solids.blocked(origin.x - 7.33 - 2.15, origin.z + 6.95, 0.02, 0.28, 1.7, 0.14)).toBe(true);
    expect(jail.solids.blocked(origin.x - 7.33 + 3.2, origin.z + 4.9, 0.02, 0.28, 1.7, 0.14)).toBe(true);
    // Booking partition has an open security gate at x = 5.0, z = -1.5
    expect(jail.solids.blocked(origin.x + 5.0, origin.z - 1.5, 0.02, 0.28, 1.7, 0.14)).toBe(false);
    expect(jail.solids.blocked(origin.x - 2.0, origin.z - 1.5, 0.02, 0.28, 1.7, 0.14)).toBe(true);
    // Officer Hale stands right outside Cell 0 bars so jailed players can talk to him (< 3.0m)
    const hale = jail.npcs.find((n) => n.id === 'guard');
    expect(hale).toBeDefined();
    const distFromBars = Math.hypot(-6.6 - hale!.person.group.position.x, 3.45 - hale!.person.group.position.z);
    expect(distFromBars).toBeLessThan(2.5);
  });

  it('Marco is visibly behind the bar in The Gilded Lion Pub and directly talkable for the lore quest', () => {
    const pub = buildInterior('gilded_lion', 'pub', 'The Gilded Lion Pub', '#f59e0b', origin, dummyPerson, null);
    const marco = pub.npcs.find((n) => n.id === 'bartender' && n.dialogue === 'bartender');
    const tom = pub.npcs.find((n) => n.id === 'tom' && n.dialogue === 'tom');
    expect(marco).toBeDefined();
    expect(marco!.name).toBe('Marco');
    expect(tom).toBeDefined();

    // Open floor right in front of Marco at (0, 4.35) must be unobstructed (no stool blocking center)
    expect(pub.solids.blocked(origin.x, origin.z + 4.35, 0.02, 0.28, 1.7, 0.14)).toBe(false);
    // Distance from front of bar (0, 4.35) to Marco must be easily within talk reach (< 2.2m)
    const distToMarco = Math.hypot(marco!.person.group.position.x - 0, marco!.person.group.position.z - 4.35);
    expect(distToMarco).toBeLessThan(2.2);

    // Bar counter, stools, pool table and jukebox must be solid
    expect(pub.solids.blocked(origin.x, origin.z + 5.4, 0.02, 0.28, 1.7, 0.14)).toBe(true);
    expect(pub.solids.blocked(origin.x - 1.9, origin.z + 4.15, 0.02, 0.28, 1.7, 0.14)).toBe(true);
    expect(pub.solids.blocked(origin.x + 6.8, origin.z + 3.2, 0.02, 0.28, 1.7, 0.14)).toBe(true);

    // Lore quest Step 0 wires directly to Marco ('bartender') and exposes the ★ story choice
    const story = { ...newStory(), origin: 'dock' as const };
    const step0 = currentStep(story);
    expect(step0?.id).toBe('umbrella');
    expect(step0?.who).toBe('bartender');
    const tree = getTalkTree('bartender', {
      story,
      tipsy: 0,
      hunger: 80,
      cash: 500,
      jailSec: 0,
      bail: 0,
      points: 0,
      hour: 18,
      health: 100,
      carHealth: 100,
      repairCost: 0,
      insured: false,
      lawsuit: 0,
      medCost: 50,
    });
    expect(tree?.start.choices.some((c) => c.action === 'story' && c.label.includes(STEPS[0].goal))).toBe(true);
  });

  it('24/7 Mart has solid stocked aisles, clear customer walkways, and Ahmed positioned cleanly behind checkout', () => {
    const store = buildInterior('mart247', 'store', '24/7 Mart', '#22c55e', origin, dummyPerson, null);
    const ahmed = store.npcs.find((n) => n.id === 'cashier');
    const linda = store.npcs.find((n) => n.id === 'shopper');
    expect(ahmed).toBeDefined();
    expect(linda).toBeDefined();

    // Gondola shelving aisles & back coolers & checkout counter must block walking
    for (const gx of [-6.8, -2.4, 2.0]) {
      expect(store.solids.blocked(origin.x + gx, origin.z + 0.8, 0.02, 0.28, 1.7, 0.14)).toBe(true);
    }
    expect(store.solids.blocked(origin.x, origin.z + 7.4, 0.02, 0.28, 1.7, 0.14)).toBe(true);
    expect(store.solids.blocked(origin.x + 7.4, origin.z - 3.8, 0.02, 0.28, 1.7, 0.14)).toBe(true);

    // Shopping corridors & customer checkout lane must be clear
    expect(store.solids.blocked(origin.x - 0.2, origin.z + 0.8, 0.02, 0.28, 1.7, 0.14)).toBe(false);
    expect(store.solids.blocked(origin.x + 5.8, origin.z - 3.8, 0.02, 0.28, 1.7, 0.14)).toBe(false);

    // Ahmed stands clearly behind checkout (x = 9.0, outside counter x = 6.8..8.0) and reachable from customer lane (x = 6.1)
    expect(ahmed!.person.group.position.x).toBeGreaterThan(8.3);
    const distToAhmed = Math.hypot(ahmed!.person.group.position.x - 6.1, ahmed!.person.group.position.z - (-3.8));
    expect(distToAhmed).toBeLessThan(3.1);
  });
});
