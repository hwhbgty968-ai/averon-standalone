import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

/**
 * Generates an equirectangular HDR-like sunset/city sky texture for PMREMGenerator
 * so metallic cars, glass towers, and wet asphalt have REAL sky & horizon reflections!
 */
export function createEnvironmentEquirectTexture(mode: 'golden' | 'day' | 'night'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);

  if (mode === 'golden') {
    grad.addColorStop(0.0, '#2a2a68');
    grad.addColorStop(0.32, '#8b4682');
    grad.addColorStop(0.48, '#ff8e52');
    grad.addColorStop(0.54, '#ffd28e');
    grad.addColorStop(0.60, '#443a56');
    grad.addColorStop(1.0, '#181e2c');
  } else if (mode === 'night') {
    grad.addColorStop(0.0, '#070e22');
    grad.addColorStop(0.38, '#14264a');
    grad.addColorStop(0.50, '#244278');
    grad.addColorStop(0.58, '#1a2844');
    grad.addColorStop(1.0, '#0a101d');
  } else {
    grad.addColorStop(0.0, '#1b64c8');
    grad.addColorStop(0.40, '#6bb8f8');
    grad.addColorStop(0.52, '#e2f0ff');
    grad.addColorStop(0.58, '#6a7888');
    grad.addColorStop(1.0, '#2c3442');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Add glowing solar/neon specular hotspots for crisp car & glass reflections
  if (mode === 'golden') {
    const sunG = ctx.createRadialGradient(128, 122, 4, 128, 122, 68);
    sunG.addColorStop(0, 'rgba(255, 245, 210, 1)');
    sunG.addColorStop(0.3, 'rgba(255, 180, 96, 0.75)');
    sunG.addColorStop(1, 'rgba(255, 140, 80, 0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(40, 40, 180, 160);
  } else if (mode === 'night') {
    // City skyline neon reflection bands along horizon
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(56,189,248,0.55)' : i % 3 === 1 ? 'rgba(244,114,182,0.45)' : 'rgba(255,210,120,0.5)';
      ctx.fillRect(i * 22 + 4, 118, 12, 16);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWetAsphaltTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#252b36';
  ctx.fillRect(0, 0, 512, 512);

  let q = 2203;
  const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26000; i++) {
    const v = 26 + rnd() * 40;
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 7},.75)`;
    const k = 1 + rnd() * 1.4;
    ctx.fillRect(rnd() * 512, rnd() * 512, k, k);
  }

  // Tyre wear tracks
  ctx.fillStyle = 'rgba(14, 18, 24, 0.34)';
  ctx.fillRect(0, 106, 512, 62);
  ctx.fillRect(0, 344, 512, 62);

  // Crisp white solid edge lines
  ctx.fillStyle = '#eef4fc';
  ctx.fillRect(0, 24, 512, 9);
  ctx.fillRect(0, 479, 512, 9);

  // Crisp double-amber dashed center divider
  ctx.fillStyle = '#fbbf24';
  for (let x = 20; x < 512; x += 128) {
    ctx.fillRect(x, 249, 78, 12);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // High-contrast wet puddle roughness map (dark = mirror wet reflections!)
  const [rc, rctx] = makeCanvas(512, 512);
  rctx.fillStyle = '#383838';
  rctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 22; i++) {
    const px = ((i * 97 + 40) % 440) + 36;
    const py = ((i * 151 + 60) % 380) + 66;
    const rx = 44 + (i % 4) * 20;
    const ry = 26 + (i % 3) * 14;
    const grad = rctx.createRadialGradient(px, py, 4, px, py, rx);
    grad.addColorStop(0, '#060606');
    grad.addColorStop(1, 'rgba(56,56,56,0)');
    rctx.fillStyle = grad;
    rctx.beginPath();
    rctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    rctx.fill();
  }
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap };
}

export function createStonePavingTexture(): THREE.CanvasTexture {
  // 8 m of paving: 1 m slabs laid in a running bond, each a slightly different stone
  const S = 1024;
  const N = 8;
  const [c, ctx] = makeCanvas(S, S);
  let q = 4711;
  const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = '#6d6f74';
  ctx.fillRect(0, 0, S, S);
  const step = S / N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = 146 + rnd() * 26;
    const warm = rnd() * 9 - 2;
    const x0 = x * step + (y % 2 ? step / 2 : 0);
    for (const ox of [x0, x0 - S]) { // slabs that cross the edge wrap round, so the pattern tiles
      ctx.fillStyle = `rgb(${v + warm},${v + 2},${v + 6 - warm})`;
      ctx.fillRect(ox + 1.5, y * step + 1.5, step - 3, step - 3);
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; // worn, lighter edge
      ctx.fillRect(ox + 1.5, y * step + 1.5, step - 3, 2);
    }
  }
  for (let i = 0; i < 15000; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(30,34,42,0.13)';
    const k = 1 + rnd() * 2;
    ctx.fillRect(rnd() * S, rnd() * S, k, k);
  }
  for (let i = 0; i < 26; i++) { // faint stains
    const r = 20 + rnd() * 60;
    const px = r + rnd() * (S - 2 * r);
    const py = r + rnd() * (S - 2 * r);
    const g = ctx.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, 'rgba(50,52,60,0.13)');
    g.addColorStop(1, 'rgba(50,52,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Street level of a city block, 20 m wide by 10 m tall: two shops with displays and signs, and offices above. */
export function createShopfrontTextures(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture; ormMap: THREE.CanvasTexture } {
  const W = 1024;
  const H = 512;
  const [c, ctx] = makeCanvas(W, H);
  const [ec, e] = makeCanvas(W, H);
  const [oc, o] = makeCanvas(W, H);
  let q = 977;
  const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = '#b9b2a6';
  ctx.fillRect(0, 0, W, H);
  e.fillStyle = '#000';
  e.fillRect(0, 0, W, H);
  o.fillStyle = 'rgb(255,205,0)';
  o.fillRect(0, 0, W, H);
  for (let i = 0; i < 6000; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.16)'; // stone courses
  for (let y = 18; y < H; y += 26) ctx.fillRect(0, y, W, 1.5);
  const glass = (x: number, y: number, w: number, h: number, top: string, low: string, lit: string | null): void => {
    const g = ctx.createLinearGradient(x, y, x + w * 0.3, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, low);
    ctx.fillStyle = '#20242a';
    ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    o.fillStyle = 'rgb(255,26,120)';
    o.fillRect(x, y, w, h);
    if (lit) {
      const l = e.createLinearGradient(x, y, x, y + h);
      l.addColorStop(0, lit);
      l.addColorStop(1, '#6b4322');
      e.fillStyle = l;
      e.fillRect(x, y, w, h);
    }
  };
  const both = (style: string, x: number, y: number, w: number, h: number): void => { ctx.fillStyle = style; ctx.fillRect(x, y, w, h); e.fillStyle = 'rgba(0,0,0,.72)'; e.fillRect(x, y, w, h); };
  // Upper floor
  for (let k = 0; k < 8; k++) glass(k * 128 + 22, 62, 84, 112, '#6f8fa3', '#2f4657', rnd() < 0.6 ? '#ffdca6' : null);
  ctx.fillStyle = '#d6cfc2';
  ctx.fillRect(0, 0, W, 20);
  ctx.fillRect(0, 206, W, 14);
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  ctx.fillRect(0, 20, W, 7);
  ctx.fillRect(0, 220, W, 7);
  // Two shops
  const shops: [string, string, string][] = [['LUMEN & CO', '#17463f', '#d8f3e6'], ['ORBIT HOME', '#5a2333', '#ffe3d2']];
  shops.forEach(([name, tone, ink], s) => {
    const x0 = s * 512;
    ctx.fillStyle = '#8f887c';
    ctx.fillRect(x0, 220, 22, H - 220);
    ctx.fillRect(x0 + 490, 220, 22, H - 220);
    ctx.fillStyle = tone;
    ctx.fillRect(x0 + 22, 236, 468, 50);
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(x0 + 22, 236, 468, 3);
    for (const k of [ctx, e]) {
      k.fillStyle = k === e ? '#fff2d8' : ink;
      k.font = '800 30px system-ui, sans-serif';
      k.textAlign = 'center';
      k.textBaseline = 'middle';
      k.fillText(name, x0 + 256, 262);
    }
    ctx.fillStyle = tone;
    ctx.fillRect(x0 + 22, 286, 468, H - 286);
    for (const [wx, ww] of [[34, 168], [310, 168]]) {
      glass(x0 + wx, 298, ww, 176, '#7d98a6', '#33424c', '#ffd79a');
      for (let k = 0; k < 4; k++) { // things in the window
        const hh = 24 + rnd() * 66;
        both(['#c9a27a', '#8b4f4f', '#4f6f7f', '#d8d2c4', '#6f7f58'][Math.floor(rnd() * 5)], x0 + wx + 10 + k * 40, 474 - hh, 22 + rnd() * 10, hh);
      }
      both('#20242a', x0 + wx + ww / 2 - 2, 298, 4, 176);
      ctx.fillStyle = 'rgba(255,255,255,.16)'; // slanted reflection
      ctx.beginPath();
      ctx.moveTo(x0 + wx + 20, 474); ctx.lineTo(x0 + wx + 78, 298); ctx.lineTo(x0 + wx + 104, 298); ctx.lineTo(x0 + wx + 46, 474);
      ctx.fill();
    }
    glass(x0 + 218, 304, 76, 202, '#7d98a6', '#2f3c45', '#ffdfae');
    both('#20242a', x0 + 254, 304, 4, 202);
    both('#d6b25a', x0 + 246, 396, 4, 40);
    both('#d6b25a', x0 + 262, 396, 4, 40);
  });
  ctx.fillStyle = 'rgba(0,0,0,.28)'; // grime where the wall meets the pavement
  ctx.fillRect(0, H - 9, W, 9);
  const mk = (cv: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(cv);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  return { map: mk(c, true), emissiveMap: mk(ec, true), ormMap: mk(oc, false) };
}

export type FacadeStyle = 'glass' | 'stucco' | 'concrete' | 'deco';

/**
 * Facade set: albedo, window glow, and an ORM map that keeps glass mirror-smooth while the wall stays matte.
 * Windows are dark reflective glass by day; the glow map only matters once the lights come on.
 */
/**
 * House windows. Top row: four small windows (curtains open, half drawn, blind, dark room). Bottom row: a wide living
 * room behind floor-to-ceiling glass. The emissive map is the same rooms with the lights on.
 */
export function createHomeWindowTextures(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const paint = (night: boolean): THREE.CanvasTexture => {
    const [c, x] = makeCanvas(1024, 512);
    const room = (l: number, t: number, w: number, h: number, lit: boolean): void => {
      const g = x.createLinearGradient(0, t, 0, t + h);
      if (night) {
        g.addColorStop(0, lit ? '#ffdca0' : '#0b0d14');
        g.addColorStop(1, lit ? '#b8742e' : '#06070b');
      } else {
        g.addColorStop(0, '#46525c');
        g.addColorStop(1, '#1d2429');
      }
      x.fillStyle = g;
      x.fillRect(l, t, w, h);
    };
    const curtain = (l: number, t: number, w: number, h: number, lit: boolean): void => {
      for (let i = 0; i < w; i += 2) {
        const f = 0.78 + 0.22 * Math.sin(i * 0.42);
        const [r, g, b] = night ? (lit ? [224, 158, 92] : [16, 17, 24]) : [206, 200, 188];
        x.fillStyle = `rgb(${r * f},${g * f},${b * f})`;
        x.fillRect(l + i, t, 2, h);
      }
    };
    const lamp = (cx: number, base: number, s: number): void => {
      x.fillStyle = night ? '#3a2412' : '#20262b';
      x.fillRect(cx - 2 * s, base - 46 * s, 4 * s, 46 * s);
      x.fillStyle = night ? '#fff6dc' : '#8d8676';
      x.beginPath();
      x.moveTo(cx - 12 * s, base - 74 * s);
      x.lineTo(cx + 12 * s, base - 74 * s);
      x.lineTo(cx + 20 * s, base - 44 * s);
      x.lineTo(cx - 20 * s, base - 44 * s);
      x.fill();
    };
    const dark = night ? '#6b3f18' : '#161c20';
    // 1: open curtains, lamp and a picture
    room(0, 0, 256, 256, true);
    x.fillStyle = dark;
    x.fillRect(96, 60, 66, 48);
    lamp(176, 256, 1.6);
    curtain(0, 0, 50, 256, true);
    curtain(212, 0, 44, 256, true);
    // 2: half drawn
    room(256, 0, 256, 256, true);
    curtain(256, 0, 96, 256, true);
    curtain(420, 0, 92, 256, true);
    // 3: blind two thirds down
    room(512, 0, 256, 256, true);
    for (let y = 0; y < 164; y += 10) {
      x.fillStyle = night ? '#d89a55' : '#cfcac0';
      x.fillRect(512, y, 256, 8);
      x.fillStyle = night ? '#8a5526' : '#8f8b83';
      x.fillRect(512, y + 8, 256, 2);
    }
    // 4: nobody home
    room(768, 0, 256, 256, false);
    curtain(768, 0, 46, 256, false);
    curtain(980, 0, 44, 256, false);
    // Living room: sofa, shelves, pictures, lamps
    room(0, 256, 1024, 256, true);
    x.fillStyle = dark;
    x.fillRect(120, 430, 230, 82);
    x.fillRect(104, 456, 262, 56);
    x.fillRect(560, 330, 150, 182);
    for (const px of [170, 250, 830]) x.fillRect(px, 312, 56, 44);
    x.fillStyle = night ? '#c98a45' : '#59646b';
    for (let r = 0; r < 4; r++) for (let k = 0; k < 9; k++) x.fillRect(568 + k * 15, 342 + r * 42, 10, 30);
    lamp(420, 512, 1.7);
    lamp(900, 512, 1.7);
    curtain(0, 256, 54, 256, true);
    curtain(970, 256, 54, 256, true);
    if (!night) {
      // Sky caught in the glass
      for (const [l, t, w, h] of [[0, 0, 256, 256], [256, 0, 256, 256], [512, 0, 256, 256], [768, 0, 256, 256], [0, 256, 1024, 256]]) {
        const g = x.createLinearGradient(l, t, l + w * 0.35, t + h);
        g.addColorStop(0, 'rgba(170,205,232,.62)');
        g.addColorStop(0.45, 'rgba(150,188,216,.26)');
        g.addColorStop(0.46, 'rgba(150,188,216,.08)');
        g.addColorStop(1, 'rgba(120,150,170,.04)');
        x.fillStyle = g;
        x.fillRect(l, t, w, h);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { map: paint(false), emissiveMap: paint(true) };
}

export function createSkyscraperFacadeTextures(
  seed: number,
  baseHex: string,
  cols = 6,
  rows = 14,
  style: FacadeStyle = 'glass',
  allLit = false
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture; ormMap: THREE.CanvasTexture } {
  const W = 512;
  const H = 1024;
  const [c, ctx] = makeCanvas(W, H);
  const [ec, ectx] = makeCanvas(W, H);
  const [oc, octx] = makeCanvas(W, H);
  let s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, W, H);
  octx.fillStyle = 'rgb(255,205,0)'; // wall: rough, non-metal
  octx.fillRect(0, 0, W, H);
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, W, H);
  // Wall grain and vertical weathering
  for (let i = 0; i < 5200; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 3);
  }

  const cw = W / cols;
  const ch = H / rows;
  const g = style === 'glass';
  const inX = g ? 0.035 : style === 'deco' ? 0.2 : 0.14;
  const top = g ? 0.06 : 0.2;
  const hF = g ? 0.74 : style === 'stucco' ? 0.66 : 0.55;
  for (let r = 0; r < rows; r++) {
    const y0 = r * ch;
    // Slab edge with a soft shadow under it
    if (!g) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, y0, W, ch * 0.055);
      const sh = ctx.createLinearGradient(0, y0 + ch * 0.055, 0, y0 + ch * 0.2);
      sh.addColorStop(0, 'rgba(0,0,0,0.3)');
      sh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sh;
      ctx.fillRect(0, y0 + ch * 0.055, W, ch * 0.16);
    }
    for (let k = 0; k < cols; k++) {
      const x = k * cw + cw * inX;
      const y = y0 + ch * top;
      const w = cw * (1 - inX * 2);
      const h = ch * hF;
      const v = rnd();
      const gl = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
      gl.addColorStop(0, g ? '#86a9be' : '#3a5468');
      gl.addColorStop(0.5, g ? '#557890' : '#1f3240');
      gl.addColorStop(1, g ? '#2f4a5c' : '#14222d');
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x - 2, y - 3, w + 4, h + 5);
      ctx.fillStyle = gl;
      ctx.fillRect(x, y, w, h);
      if (v < 0.42) { // blinds or curtains behind the glass
        ctx.fillStyle = v < 0.2 ? 'rgba(226,214,190,0.34)' : 'rgba(200,210,220,0.22)';
        if (v < 0.2) { ctx.fillRect(x, y, w * 0.24, h); ctx.fillRect(x + w * 0.76, y, w * 0.24, h); }
        else ctx.fillRect(x, y, w, h * (0.2 + v));
      }
      ctx.fillStyle = g ? 'rgba(190,205,215,0.5)' : 'rgba(235,235,230,0.75)'; // frame
      ctx.fillRect(x + w / 2 - 1, y, 2, h);
      if (!g) { ctx.fillRect(x - 1, y + h, w + 2, 4); ctx.fillRect(x, y + h * 0.3, w, 1.5); }
      octx.fillStyle = 'rgb(255,22,190)';
      octx.fillRect(x, y, w, h);

      if (allLit || rnd() < 0.38) {
        const e = ectx.createLinearGradient(x, y, x, y + h);
        const cool = !allLit && rnd() < 0.25;
        e.addColorStop(0, allLit ? '#ffffff' : cool ? '#cfe4ff' : '#ffdca0');
        e.addColorStop(1, allLit ? '#8a8a8a' : cool ? '#5d7ea8' : '#a8662a');
        ectx.fillStyle = e;
        ectx.fillRect(x, y, w, h);
        ectx.fillStyle = 'rgba(0,0,0,0.55)'; // furniture and mullion silhouettes
        ectx.fillRect(x + w / 2 - 1, y, 2, h);
        ectx.fillRect(x + w * rnd() * 0.7, y + h * 0.68, w * 0.3, h * 0.32);
      }
    }
    if (style === 'stucco') { // balcony with glass rail
      const by = y0 + ch * 0.78;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, by + ch * 0.17, W, ch * 0.06);
      for (let k = 0; k < cols; k += 2) {
        ctx.fillStyle = 'rgba(170,205,210,0.8)';
        ctx.fillRect(k * cw + 6, by, cw - 12, ch * 0.15);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fillRect(k * cw + 4, by - 3, cw - 8, 4);
        octx.fillStyle = 'rgb(255,40,120)';
        octx.fillRect(k * cw + 6, by, cw - 12, ch * 0.15);
      }
    }
  }
  if (style === 'deco') for (let k = 0; k <= cols; k++) { // vertical fins
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(k * cw - 7, 0, 9, H);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(k * cw + 2, 0, 5, H);
  }
  if (g) for (let k = 0; k <= cols; k++) {
    ctx.fillStyle = 'rgba(215,225,232,0.4)';
    ctx.fillRect(k * cw - 2, 0, 4, H);
  }

  const mk = (cv: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(cv);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  return { map: mk(c, true), emissiveMap: mk(ec, true), ormMap: mk(oc, false) };
}

/** 20 m wide street: worn asphalt, double yellow centre, dashed lanes, edge lines. Tiles every 24 m along V. */
export function createStreetTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; plain: THREE.CanvasTexture } {
  const S = 1024;
  let s = 4711;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const asphalt = (lines: boolean): HTMLCanvasElement => {
    const [c, x] = makeCanvas(S, S);
    x.fillStyle = '#4a4b4f';
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < 60000; i++) {
      const v = 52 + rnd() * 56;
      x.fillStyle = `rgba(${v},${v},${v + 3},0.55)`;
      x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
    }
    for (let i = 0; i < 9; i++) { // repair patches
      x.fillStyle = `rgba(${rnd() > 0.5 ? '24,25,28' : '110,110,112'},0.2)`;
      x.fillRect(rnd() * S, rnd() * S, 40 + rnd() * 130, 60 + rnd() * 240);
    }
    if (lines) {
      for (const cx of [0.235, 0.41, 0.59, 0.765]) for (const o of [-0.036, 0.036]) { // tyre-polished tracks
        const g = x.createLinearGradient((cx + o - 0.022) * S, 0, (cx + o + 0.022) * S, 0);
        g.addColorStop(0, 'rgba(18,18,21,0)'); g.addColorStop(0.5, 'rgba(18,18,21,0.34)'); g.addColorStop(1, 'rgba(18,18,21,0)');
        x.fillStyle = g;
        x.fillRect((cx + o - 0.022) * S, 0, 0.044 * S, S);
      }
      x.strokeStyle = 'rgba(20,20,22,0.7)'; // tar-sealed cracks
      for (let i = 0; i < 9; i++) {
        x.lineWidth = 1.5 + rnd() * 2;
        x.beginPath();
        let px = rnd() * S, py = rnd() * S;
        x.moveTo(px, py);
        for (let k = 0; k < 9; k++) { px += (rnd() - 0.5) * 60; py += rnd() * 46; x.lineTo(px, py); }
        x.stroke();
      }
      x.fillStyle = 'rgba(232,178,44,0.95)';
      x.fillRect(0.4915 * S, 0, 6, S);
      x.fillRect(0.503 * S, 0, 6, S);
      x.fillStyle = 'rgba(232,232,226,0.88)';
      x.fillRect(0.152 * S, 0, 6, S);
      x.fillRect(0.842 * S, 0, 6, S);
      for (const lx of [0.322, 0.672]) for (let y = 0; y < 2; y++) x.fillRect(lx * S, y * 512 + 90, 6, 150);
      for (let i = 0; i < 5000; i++) { // paint wear
        x.fillStyle = 'rgba(74,75,79,0.7)';
        x.fillRect(rnd() * S, rnd() * S, 2, 1 + rnd() * 3);
      }
    }
    return c;
  };
  const tex = (cv: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [rc, rx] = makeCanvas(256, 256);
  rx.fillStyle = '#c8c8c8';
  rx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16; i++) {
    const px = rnd() * 256, py = rnd() * 256, r = 14 + rnd() * 34;
    const g = rx.createRadialGradient(px, py, 2, px, py, r);
    g.addColorStop(0, 'rgba(70,70,70,0.85)');
    g.addColorStop(1, 'rgba(120,120,120,0)');
    rx.fillStyle = g;
    rx.fillRect(px - r, py - r, r * 2, r * 2);
  }
  return { map: tex(asphalt(true), true), roughnessMap: tex(rc, false), plain: tex(asphalt(false), true) };
}

export function createSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  fgHex: string,
  borderHex: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.fillStyle = fgHex;
  ctx.font = '900 54px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, subtitle ? 76 : 96, 450);

  if (subtitle) {
    ctx.fillStyle = borderHex;
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle, 256, 136);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
