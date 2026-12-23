import { CITY_CELLS, DISTRICT_NAME, WORLD_BOUNDS, type Cell, type District } from '../systems/cityPlan';

const TINT: Record<District, string> = { downtown: '#5b7fc4', harbor: '#b0793f', campus: '#8a66c9', suburb: '#4f9a6a', wild: '#4c8f98' };

export interface BlockMapOpts {
  picked: string;
  taken: Set<string>;
  /** Your places already standing, drawn bright. */
  you: { x: number; z: number };
  on: (c: Cell) => void;
  /** 0 to 1: how well this block suits what you are planning. */
  suits: (c: Cell) => number;
}

/** A map of the city you can choose a block from. */
export function blockMap(o: BlockMapOpts): HTMLElement {
  const wrap = document.createElement('div'), cv = document.createElement('canvas'), tip = document.createElement('div');
  wrap.className = 'co-map';
  const W = 760, sx = W / (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX), H = Math.round((WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ) * sx);
  cv.width = W; cv.height = H;
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', 'Map of the city. Click a block to choose it.');
  tip.className = 'co-map-tip';
  const px = (x: number): number => (x - WORLD_BOUNDS.minX) * sx, pz = (z: number): number => (z - WORLD_BOUNDS.minZ) * sx;
  let over: Cell | null = null;
  const at = (e: MouseEvent): Cell | null => {
    const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W / sx + WORLD_BOUNDS.minX, z = ((e.clientY - r.top) / r.height) * H / sx + WORLD_BOUNDS.minZ;
    return CITY_CELLS.find((c) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) ?? null;
  };
  const draw = (): void => {
    const g = cv.getContext('2d')!;
    g.fillStyle = '#10141c';
    g.fillRect(0, 0, W, H);
    for (const c of CITY_CELLS) {
      const taken = o.taken.has(c.id), on = c.id === o.picked;
      g.globalAlpha = taken || on ? 1 : 0.28 + o.suits(c) * 0.72;
      g.fillStyle = taken ? '#ffd27a' : TINT[c.district];
      g.fillRect(px(c.x0) + 0.5, pz(c.z0) + 0.5, c.w * sx - 1, (c.z1 - c.z0) * sx - 1);
      g.globalAlpha = 1;
      if (on || c === over) { g.strokeStyle = on ? '#ffffff' : '#ffd8b0'; g.lineWidth = on ? 3 : 2; g.strokeRect(px(c.x0) - 1, pz(c.z0) - 1, c.w * sx + 2, (c.z1 - c.z0) * sx + 2); }
    }
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(px(o.you.x), pz(Math.min(o.you.z, WORLD_BOUNDS.maxZ)), 4, 0, 7); g.fill();
    const c = over ?? CITY_CELLS.find((q) => q.id === o.picked);
    tip.textContent = c ? `${c.name}, ${DISTRICT_NAME[c.district]}${o.taken.has(c.id) ? '. You are already here.' : ''}` : 'Click a block. Brighter blocks suit you better.';
  };
  cv.onmousemove = (e) => { const c = at(e); if (c !== over) { over = c; draw(); } };
  cv.onmouseleave = () => { over = null; draw(); };
  cv.onclick = (e) => { const c = at(e); if (c && !o.taken.has(c.id)) o.on(c); };
  wrap.append(cv, tip);
  const key = document.createElement('div');
  key.className = 'co-map-key';
  key.innerHTML = (Object.keys(TINT) as District[]).map((d) => `<span><i style="background:${TINT[d]}"></i>${DISTRICT_NAME[d]}</span>`).join('') + '<span><i style="background:#ffd27a"></i>Yours</span><span><i style="background:#fff;border-radius:50%"></i>You</span>';
  wrap.append(key);
  draw();
  return wrap;
}
