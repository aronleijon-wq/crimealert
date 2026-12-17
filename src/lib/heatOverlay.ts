// The Värmekarta drawn over a map (AppleMap), as glowing heat on its own canvas. It knows the map
// only as the part of the flat map in view (MapKit's visibleMapRect, 0 to 1), so it needs nothing
// from MapKit to draw, and is tested without it.
//
// The heat is a density: each glow spreads its crimes over a soft round patch, and where patches
// meet they add up, so a busy part of town is one warm field with hot cores, not a row of dots.
// It is summed on a coarse grid of a few pixels and the browser smooths it when the grid is
// stretched to the screen, which keeps a full drawing at a few milliseconds.
//
// That is still too long for every frame while the map moves. So it is drawn once with a margin
// around the view, and while the map moves the finished picture is only moved and scaled with the
// map (a CSS transform, which the graphics card does), and drawn again when the map stops, or when
// a long move has left the margin.
import { gridSize, heatCells, heatKernel, heatLevel, heatPalette, heatPeaks, heatRadius, heatScale, heatStrength, latitudeAt, pixelsPerKm, type HeatArea, type HeatCell, type HeatTier } from './heatmap';

/** The part of the flat map in view, as MapKit's MapRect: x and y from the top left, 0 to 1 */
export interface MapView {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A glow as drawn, where it was on the screen */
interface Drawn extends HeatCell {
  sx: number;
  sy: number;
}

/** The margin drawn around the view, as a share of it on each side */
const MARGIN = 0.25;
/** A moving map is drawn again when it has zoomed this much since */
const REDRAW_SCALE = 1.45;
const REDRAW_EVERY_MS = 160;

/** Below this share of the scale nothing is drawn, so the map is not fogged by single areas far apart */
const FLOOR = 0.02;

export class HeatOverlay {
  /** Moved with the map; holds the heat and the ring around a picked glow */
  private readonly layer: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ring: HTMLDivElement;
  private readonly palette = heatPalette();
  private field = new Float32Array(0);
  private areas: HeatArea[] = [];
  private cells: { size: number; cells: HeatCell[]; peaks: number[]; reach: number } | null = null;
  private drawn: { view: MapView; k: number; ky: number; left: number; top: number; glows: Drawn[]; radius: number; at: number } | null = null;
  private picked: string | null = null;
  private moving = false;
  private frame = 0;
  private tier: HeatTier | null = null;
  private readonly resize: ResizeObserver | null;

  constructor(
    private readonly parent: HTMLElement,
    private readonly view: () => MapView | null,
    private readonly onTier: (tier: HeatTier) => void = () => {},
  ) {
    this.layer = document.createElement('div');
    this.layer.setAttribute('aria-hidden', 'true');
    this.layer.dataset.heat = '';
    // Above the map, under nothing that is tapped. No blend mode: blending with the map below
    // doubled the work of each frame while the map moved; the colours carry their own see-through
    this.layer.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:5;transform-origin:0 0;will-change:transform;opacity:0;transition:opacity .4s ease;';
    this.canvas = document.createElement('canvas');
    // The coarse grid, stretched smooth by the browser
    this.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;image-rendering:auto;';
    this.ring = document.createElement('div');
    this.ring.style.cssText = 'position:absolute;display:none;border-radius:50%;border:2px solid rgba(255,255,255,.95);box-shadow:0 0 0 1px rgba(0,0,0,.35),0 0 18px rgba(255,255,255,.35);';
    this.layer.append(this.canvas, this.ring);
    parent.appendChild(this.layer);
    this.resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.draw()) : null;
    this.resize?.observe(parent);
  }

  setAreas(areas: HeatArea[]) {
    this.areas = areas;
    this.cells = null;
    this.draw();
  }

  /** The glow picked by a tap, by its first area, with a ring around it */
  setPicked(deso: string | null) {
    this.picked = deso;
    this.draw();
  }

  /** The map starts to move: follow it each frame */
  moveStart() {
    if (this.moving) return;
    this.moving = true;
    const follow = () => {
      if (!this.moving) return;
      this.follow();
      this.frame = requestAnimationFrame(follow);
    };
    this.frame = requestAnimationFrame(follow);
  }

  /** The map stopped: draw it sharp where it is */
  moveEnd() {
    this.moving = false;
    cancelAnimationFrame(this.frame);
    this.draw();
  }

  /** The glow nearest a point on the screen (pixels from the map's top left), if one is that close */
  pick(x: number, y: number): HeatCell | null {
    const d = this.drawn;
    if (!d) return null;
    const v = this.view();
    // Where the point was when the heat was drawn, if the map has moved a little since
    const at = v ? { x: ((x / (this.parent.clientWidth / v.width) + v.x) - d.view.x) * d.k, y: ((y / (this.parent.clientHeight / v.height) + v.y) - d.view.y) * d.ky } : { x, y };
    let best: Drawn | null = null;
    let bestDistance = Infinity;
    for (const g of d.glows) {
      const distance = Math.hypot(g.sx - at.x, g.sy - at.y);
      if (distance < d.radius * 0.8 && distance < bestDistance) { best = g; bestDistance = distance; }
    }
    return best;
  }

  destroy() {
    this.moving = false;
    cancelAnimationFrame(this.frame);
    this.resize?.disconnect();
    this.layer.remove();
  }

  /** Moves the last picture with the map, or draws again when it no longer covers the view */
  private follow() {
    const d = this.drawn;
    const v = this.view();
    if (!d || !v) return;
    const w = this.parent.clientWidth;
    const k = w / v.width;
    const scale = k / d.k;
    const now = performance.now();
    const off = v.x < d.left || v.y < d.top || v.x + v.width > d.left + (w * (1 + 2 * MARGIN)) / d.k || v.y + v.height > d.top + (this.parent.clientHeight * (1 + 2 * MARGIN)) / d.ky;
    if ((scale > REDRAW_SCALE || scale < 1 / REDRAW_SCALE || off) && now - d.at > REDRAW_EVERY_MS) {
      this.draw();
      return;
    }
    this.place(v, d);
  }

  private place(v: MapView, d: NonNullable<HeatOverlay['drawn']>) {
    const k = this.parent.clientWidth / v.width;
    const ky = this.parent.clientHeight / v.height;
    this.layer.style.transform = `translate(${(d.left - v.x) * k}px, ${(d.top - v.y) * ky}px) scale(${k / d.k}, ${ky / d.ky})`;
  }

  private draw() {
    const v = this.view();
    const w = this.parent.clientWidth;
    const h = this.parent.clientHeight;
    if (!v || !w || !h || !(v.width > 0) || !(v.height > 0)) return;
    const k = w / v.width;
    const ky = h / v.height;
    const level = heatLevel(latitudeAt(v.y) - latitudeAt(v.y + v.height));
    const radius = heatRadius(pixelsPerKm(k, v.y + v.height / 2));
    const size = gridSize(radius * 0.6, k);
    // The heat at each glow's middle, for the scale; again only when the zoom has changed enough
    const reach = radius / k;
    if (this.cells?.size !== size || Math.abs(this.cells.reach / reach - 1) > 0.15) {
      const cells = this.cells?.size === size ? this.cells.cells : heatCells(this.areas, size);
      this.cells = { size, cells, peaks: heatPeaks(cells, reach), reach };
    }

    // The picture covers the view and a margin, on a grid of `step` pixels
    const cw = w * (1 + 2 * MARGIN);
    const ch = h * (1 + 2 * MARGIN);
    const step = Math.max(2, Math.min(4, radius / 6));
    const gw = Math.ceil(cw / step);
    const gh = Math.ceil(ch / step);
    const left = v.x - MARGIN * v.width;
    const top = v.y - MARGIN * v.height;
    if (this.field.length !== gw * gh) this.field = new Float32Array(gw * gh);
    const field = this.field;
    field.fill(0);

    // Each glow adds its crimes, fading to nothing at `radius` (a quartic bump, smooth at the edge)
    const r = radius / step;
    const r2 = r * r;
    const glows: Drawn[] = [];
    const inView: number[] = [];
    const { cells, peaks } = this.cells;
    for (let c = 0; c < cells.length; c++) {
      const cell = cells[c];
      const sx = (cell.x - left) * k;
      const sy = (cell.y - top) * ky;
      if (sx < -radius || sy < -radius || sx > cw + radius || sy > ch + radius) continue;
      glows.push({ ...cell, sx: sx - MARGIN * w, sy: sy - MARGIN * h });
      inView.push(peaks[c]);
      const gx = sx / step;
      const gy = sy / step;
      const x0 = Math.max(0, Math.ceil(gx - r));
      const x1 = Math.min(gw - 1, Math.floor(gx + r));
      const y0 = Math.max(0, Math.ceil(gy - r));
      const y1 = Math.min(gh - 1, Math.floor(gy + r));
      for (let y = y0; y <= y1; y++) {
        const dy = y - gy;
        const row = y * gw;
        for (let x = x0; x <= x1; x++) {
          const dx = x - gx;
          const d = (dx * dx + dy * dy) / r2;
          if (d < 1) field[row + x] += cell.reports * heatKernel(d);
        }
      }
    }

    // Each point's crimes pick its colour, on the scale the legend shows
    const tier = heatScale(peaks, inView, level);
    if (tier.max !== this.tier?.max || tier.level !== this.tier.level) { this.tier = tier; this.onTier(tier); }
    if (this.canvas.width !== gw || this.canvas.height !== gh) { this.canvas.width = gw; this.canvas.height = gh; }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const image = ctx.createImageData(gw, gh);
    const px = image.data;
    const p = this.palette;
    for (let i = 0; i < field.length; i++) {
      const t = heatStrength(field[i], tier);
      if (t < FLOOR) continue;
      const j = Math.min(255, Math.round(t * 255)) * 4;
      const o = i * 4;
      px[o] = p[j];
      px[o + 1] = p[j + 1];
      px[o + 2] = p[j + 2];
      px[o + 3] = p[j + 3];
    }
    ctx.putImageData(image, 0, 0);
    this.layer.style.width = `${cw}px`;
    this.layer.style.height = `${ch}px`;

    const picked = this.picked && glows.find((g) => g.desos.includes(this.picked!));
    if (picked) {
      const rr = Math.max(9, Math.min(28, radius * 0.4));
      Object.assign(this.ring.style, { display: 'block', left: `${picked.sx + MARGIN * w - rr}px`, top: `${picked.sy + MARGIN * h - rr}px`, width: `${rr * 2}px`, height: `${rr * 2}px` });
    } else {
      this.ring.style.display = 'none';
    }

    this.drawn = { view: v, k, ky, left, top, glows, radius, at: performance.now() };
    this.place(v, this.drawn);
    this.layer.style.opacity = '1';
  }
}
