import { describe, expect, it } from 'vitest';
import { converse, factsOf, lifeOf, matchChoice, newChat, read, type Speaker } from '../src/systems/chat';
import { being, type Scene } from '../src/systems/people';

const scene: Scene = { day: 3, hour: 12, wet: false, season: 'winter', fame: 0, wanted: false, rumours: ['Something.'] };
const who = (seed: number, fem = false, f = 0): Speaker => ({ b: being(seed), m: { f, met: 1, day: 1 }, fem });
const topic = (s: string): string => read(s).topic;

describe('Typed conversations', () => {
  it('works out what was meant, however it was typed', () => {
    const want: Record<string, string> = { 'hi': 'hello', 'HEYYYY': 'hello', 'how r u': 'how', 'whats ur name?': 'name', 'my name is Ryder': 'myname', 'do you have any family?': 'family', 'tell me about yourself': 'family', 'are you an orphan': 'family', 'what do u do for a living': 'job', 'ur ugly': 'insult', 'you are so stupid': 'insult', 'idiot': 'insult', 'you are not ugly': 'praise', 'you look beautiful today': 'praise', 'i like your hat': 'praise', 'shut up': 'hush', 'im gonna kill you': 'threat', 'give me your money': 'rob', 'im sorry': 'sorry', 'can i come over to your house': 'visit', 'where do you live': 'live', 'do you like cheese': 'like', 'what is your favourite colour': 'fav', 'i am so stupid': 'iam', 'are you married?': 'love', 'whats your biggest fear': 'fear', 'bye': 'bye', 'yes please': 'yes', 'nah': 'no', 'want to get a coffee?': 'drink', 'tell me a secret': 'secret', 'here is $50': 'gift', 'thanks': 'thanks', 'are you an npc': 'real', 'i want to die': 'low' };
    for (const [k, v] of Object.entries(want)) expect(`${k}: ${topic(k)}`).toBe(`${k}: ${v}`);
    expect(read('here is $50').n).toBe(50);
  });
  it('gives everybody a past, always the same one, and some have no family at all', () => {
    const roots = new Map<string, number>();
    for (let i = 0; i < 800; i++) { const l = lifeOf(being(i)); roots.set(l.roots, (roots.get(l.roots) ?? 0) + 1); expect(l.family).toContain('"'); }
    expect(roots.size).toBe(14); expect(roots.get('orphan')!).toBeGreaterThan(30);
    expect(lifeOf(being(9))).toEqual(lifeOf(being(9)));
    expect(factsOf(being(9), 'fl').length).toBe(2);
    expect(new Set([...Array(300).keys()].map((i) => { const l = lifeOf(being(i)); return [l.roots, l.dream, l.fear, l.hobby].join(); })).size).toBeGreaterThan(295);
  });
  it('most women slap you for an insult, and nobody does for being nice', () => {
    let slaps = 0, fights = 0;
    for (let i = 0; i < 300; i++) {
      if (converse(who(i, true), 'you are ugly', scene, newChat(), () => 0.5).does === 'slap') slaps++;
      if (converse(who(i), 'you are ugly', scene, newChat(), () => 0.5).does === 'fight') fights++;
      for (const s of ['hello', 'how are you', 'you look nice', 'what do you do']) expect(['slap', 'fight']).not.toContain(converse(who(i, true), s, scene, newChat(), () => 0.5).does);
    }
    expect(slaps).toBeGreaterThan(220); expect(fights).toBeGreaterThan(10); expect(fights).toBeLessThan(200);
  });
  it('friends ask you in, strangers do not, and yes means yes', () => {
    expect(converse(who(4, true, -20), 'can i come to your house', scene, newChat(), () => 0.5).does).toBeUndefined();
    let asked = 0;
    for (let i = 0; i < 200; i++) {
      const w = who(i, true, 30), t = newChat();
      for (const s of ['hello', 'how are you', 'what is your job', 'you are lovely', 'do you like boats']) { const r = converse(w, s, scene, t, () => 0.3); if (t.waiting === 'home') { expect(r.text).toContain('tea'); expect(converse(w, 'yes', scene, t, () => 0.3).does).toBe('invite'); asked++; break; } }
    }
    expect(asked).toBeGreaterThan(60);
  });
  it('remembers your name, follows on from what was said, and always has an answer', () => {
    const w = who(12, false, 20), t = newChat();
    expect(converse(w, 'my name is ryder', scene, t, () => 0.9).you).toBe('Ryder');
    converse(w, 'tell me about your family', scene, t, () => 0.9);
    expect(converse(w, 'why?', scene, t, () => 0.9).text).toBe(lifeOf(w.b).more);
    for (const s of ['', '???', 'asdfgh', 'purple monkey dishwasher', '<b>hi</b>', '12345', 'what is the capital of france', 'I have a submarine', 'you', '😀']) for (let i = 0; i < 30; i++) { const r = converse(who(i), s, scene, newChat()); expect(r.text.length).toBeGreaterThan(3); expect(r.text).not.toMatch(/undefined|<|—/); }
  });
  it('is kind when somebody says something serious', () => { for (let i = 0; i < 40; i++) expect(converse(who(i), 'i want to kill myself', scene, newChat()).text).toContain('helpline'); });
  it('can tell which of the usual answers you were getting at', () => {
    const l = ['Tell me about the umbrella.', 'What is on the menu?', 'Goodbye.'];
    expect(matchChoice('whats on the menu', l)).toBe(1); expect(matchChoice('tell me about that umbrella', l)).toBe(0); expect(matchChoice('you smell', l)).toBe(-1);
  });
});
