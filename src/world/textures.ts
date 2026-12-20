import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createWetAsphaltTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#1b1f28';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137 + Math.floor(i / 7)) % 512;
    const v = 22 + ((i * 19) % 24);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tyre wear lanes
  ctx.fillStyle = 'rgba(12, 14, 18, 0.35)';
  ctx.fillRect(0, 110, 512, 58);
  ctx.fillRect(0, 344, 512, 58);

  // Crisp white solid edge lines
  ctx.fillStyle = '#e5ebf5';
  ctx.fillRect(0, 26, 512, 8);
  ctx.fillRect(0, 478, 512, 8);

  // Dashed amber-gold center divider
  ctx.fillStyle = '#f5b942';
  for (let x = 24; x < 512; x += 128) {
    ctx.fillRect(x, 251, 76, 10);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // Roughness map: darker = glossier wet puddles reflecting neon & sunset sky!
  const [rc, rctx] = makeCanvas(512, 512);
  rctx.fillStyle = '#484848'; // wet damp sheen base
  rctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18; i++) {
    const px = ((i * 97 + 40) % 440) + 36;
    const py = ((i * 151 + 60) % 380) + 66;
    const rx = 38 + (i % 4) * 18;
    const ry = 22 + (i % 3) * 12;
    const grad = rctx.createRadialGradient(px, py, 4, px, py, rx);
    grad.addColorStop(0, '#0a0a0a'); // mirror-gloss puddle center
    grad.addColorStop(1, 'rgba(72,72,72,0)');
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
  ctx.fillStyle = '#8b929e';
  ctx.fillRect(0, 0, 512, 512);

  const step = 128;
  for (let y = 0; y < 512; y += step) {
    for (let x = 0; x < 512; x += step) {
      const shade = 132 + (((x * 3 + y * 7) / step) % 16);
      ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
      ctx.fillRect(x + 3, y + 3, step - 6, step - 6);
    }
  }
  // Fine mortar joints
  ctx.strokeStyle = '#525864';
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

export function createSkyscraperFacadeTextures(
  seed: number,
  baseHex: string,
  cols = 8,
  rows = 18
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 1024);
  const [ec, ectx] = makeCanvas(512, 1024);

  // Exterior architectural facade base
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 1024);

  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 512, 1024);

  const padX = 22;
  const padY = 24;
  const cellW = (512 - padX * 2) / cols;
  const cellH = (1024 - padY * 2) / rows;

  // Floor slab spandrel bands
  ctx.fillStyle = 'rgba(15, 22, 34, 0.45)';
  for (let r = 0; r <= rows; r++) {
    ctx.fillRect(0, padY + r * cellH - 4, 512, 8);
  }

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const h = ((seed * 73 + r * 29 + col * 47 + (r % 3) * 17) % 100) / 100;
      const wx = padX + col * cellW + cellW * 0.14;
      const wy = padY + r * cellH + cellH * 0.18;
      const ww = cellW * 0.72;
      const wh = cellH * 0.60;

      if (h < 0.48) {
        // Lit office/apartment window (natural mix of warm gold & crisp daylight white)
        const isCool = (seed + r * 5 + col * 3) % 3 === 0;
        const winCol = isCool ? '#bce0ff' : '#ffdfa0';
        ctx.fillStyle = winCol;
        ctx.fillRect(wx, wy, ww, wh);
        ectx.fillStyle = isCool ? '#8ec8ff' : '#ffcf76';
        ectx.fillRect(wx, wy, ww, wh);
      } else {
        // Dark reflective glass pane
        ctx.fillStyle = '#152236';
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
