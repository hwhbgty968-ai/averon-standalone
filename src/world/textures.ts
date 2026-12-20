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

  for (let i = 0; i < 7500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137 + Math.floor(i / 7)) % 512;
    const v = 30 + ((i * 19) % 28);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
    ctx.fillRect(x, y, 2, 2);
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
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#9aa3b2';
  ctx.fillRect(0, 0, 512, 512);

  const step = 128;
  for (let y = 0; y < 512; y += step) {
    for (let x = 0; x < 512; x += step) {
      const shade = 148 + (((x * 3 + y * 7) / step) % 18);
      ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
      ctx.fillRect(x + 3, y + 3, step - 6, step - 6);
    }
  }
  ctx.strokeStyle = '#606878';
  ctx.lineWidth = 4;
  for (let i = 0; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Painted alpha-cutout leafy branch cluster texture for lush, realistic trees (zero blocky blobs!)
 */
export function createLeafClusterTexture(palette: [string, string, string]): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  // Paint 140 overlapping organic leaves in radial cluster
  for (let i = 0; i < 140; i++) {
    const angle = (i * 2.39996) % (Math.PI * 2);
    const radius = Math.sqrt(i / 140) * 98;
    const lx = 128 + Math.cos(angle) * radius;
    const ly = 128 + Math.sin(angle) * radius;
    const lw = 14 + (i % 7) * 2.2;
    const lh = 7 + (i % 5) * 1.4;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle + (i % 5) * 0.25);
    ctx.fillStyle = palette[i % 3];
    ctx.beginPath();
    ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSkyscraperFacadeTextures(
  seed: number,
  baseHex: string,
  cols = 8,
  rows = 18
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 1024);
  const [ec, ectx] = makeCanvas(512, 1024);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 1024);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 512, 1024);

  const padX = 20;
  const padY = 22;
  const cellW = (512 - padX * 2) / cols;
  const cellH = (1024 - padY * 2) / rows;

  // Architectural floor spandrels & vertical mullions
  ctx.fillStyle = 'rgba(18, 26, 40, 0.55)';
  for (let r = 0; r <= rows; r++) {
    ctx.fillRect(0, padY + r * cellH - 4, 512, 8);
  }
  ctx.fillStyle = 'rgba(200, 215, 235, 0.16)';
  for (let col = 0; col <= cols; col++) {
    ctx.fillRect(padX + col * cellW - 2, 0, 4, 1024);
  }

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const h = ((seed * 73 + r * 29 + col * 47 + (r % 3) * 17) % 100) / 100;
      const wx = padX + col * cellW + cellW * 0.12;
      const wy = padY + r * cellH + cellH * 0.16;
      const ww = cellW * 0.76;
      const wh = cellH * 0.64;

      if (h < 0.52) {
        const isCool = (seed + r * 5 + col * 3) % 3 === 0;
        const winGrad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        winGrad.addColorStop(0, isCool ? '#d4ecff' : '#ffe8b5');
        winGrad.addColorStop(1, isCool ? '#7cb6e8' : '#e0a24a');
        ctx.fillStyle = winGrad;
        ctx.fillRect(wx, wy, ww, wh);

        ectx.fillStyle = isCool ? '#9ad0ff' : '#ffd27a';
        ectx.fillRect(wx, wy, ww, wh);
      } else {
        const darkGrad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        darkGrad.addColorStop(0, '#263c5e');
        darkGrad.addColorStop(1, '#121d30');
        ctx.fillStyle = darkGrad;
        ctx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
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
  ctx.fillText(title, 256, subtitle ? 76 : 96);

  if (subtitle) {
    ctx.fillStyle = borderHex;
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle, 256, 136);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
