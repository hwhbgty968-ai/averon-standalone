import { describe, expect, it } from 'vitest';
import { callIt, canLift, carryPace, inkOf, throwHurt, throwSpeed, twoHands } from '../src/systems/lifting';

const shape = (o: Partial<Parameters<typeof callIt>[0]>): Parameters<typeof callIt>[0] => ({ w: 0.3, h: 0.3, d: 0.3, parts: 1, round: false, ball: false, hue: 'brown', metal: false, ...o });
describe('picking things up', () => {
  it('only weight stops you, and training moves the line', () => {
    expect(canLift(0)).toBeGreaterThanOrEqual(30);
    expect(canLift(100)).toBeGreaterThan(canLift(0) * 2);
    expect(canLift(50, 10)).toBeLessThan(canLift(50, 100));
  });
  it('a spoon costs you nothing and a sofa costs you a lot', () => {
    expect(carryPace(0.05, 60)).toBe(1);
    expect(carryPace(55, 60)).toBeLessThan(0.5);
    expect(carryPace(200, 60)).toBeGreaterThan(0.3);
  });
  it('heavier flies slower but lands harder, up to a point', () => {
    const cup = throwSpeed(0.4, 70), chair = throwSpeed(12, 70);
    expect(cup).toBeGreaterThan(chair);
    expect(throwHurt(12, chair)).toBeGreaterThan(throwHurt(0.4, cup));
    expect(throwHurt(0.03, 12)).toBe(1);
    expect(throwHurt(500, 17)).toBeLessThanOrEqual(58);
  });
  it('uses both arms for anything awkward', () => { expect(twoHands(0.3, 0.2)).toBe(false); expect(twoHands(2, 1.1)).toBe(true); expect(twoHands(9, 0.3)).toBe(true); });
  it('finds a word for things nobody named', () => {
    expect(inkOf(0.8, 0.1, 0.1)).toBe('red');
    expect(callIt(shape({ w: 0.5, h: 0.95, d: 0.5, parts: 6 }))).toBe('chair');
    expect(callIt(shape({ w: 0.09, h: 0.1, d: 0.09, round: true, hue: 'white' }))).toBe('cup');
    expect(callIt(shape({ hue: 'green' }))).toBe('green box');
    expect(callIt(shape({ w: 0.22, h: 0.03, d: 0.3, hue: 'blue' }))).toBe('blue book');
  });
});
