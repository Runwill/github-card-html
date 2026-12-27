import { OrthographicCamera, Vector3 } from 'three';
import type { Person } from '../lib/types';

const motifs = import.meta.glob('../assets/*.png', { eager: true, import: 'default' }) as Record<string, string>;
// Route changes replace the canvas, not the decoded source artwork.
const decoded = new Map<string, HTMLImageElement>();
const pitch = 44;
const span = pitch * 7;
const half = 246;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

export function createScene(canvas: HTMLCanvasElement, login: boolean, invalidate: () => void) {
  const ctx = canvas.getContext('2d')!;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2000);
  const requested = new Set<string>();
  const stamps = new Map<string, HTMLCanvasElement>();
  let colors: Record<string, string> = {};
  const nameFont = getComputedStyle(canvas).getPropertyValue('--font-roster').trim();
  let width = 0, height = 0, scale = 1, pixel = 1;
  let lastPosition = 0, travel = 0;

  function resize(box?: ResizeObserverSize) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    // Allow native phone resolution without raising the cost of large, continuously moving scenes.
    const density = !login && w * h * dpr ** 2 <= 1920 * 1080 ? dpr : Math.min(dpr, 2);
    // The browser snaps both edges, not the length. A single extra row resamples every inscription.
    const pixels = (css: number, measured?: number) => {
      if (!login && measured && density === dpr) {
        if (Math.abs(measured - css * density) <= 2) return measured;
        // Some scaled viewports report the snapped box in CSS pixels.
        if (Math.abs(measured - css) <= 1) return Math.round(measured * density);
      }
      return Math.round(css * density);
    };
    const cols = pixels(w, box?.inlineSize), rows = pixels(h, box?.blockSize);
    if (width === w && height === h && pixel === density && canvas.width === cols && canvas.height === rows) return;
    width = w;
    height = h;
    pixel = density;
    canvas.width = cols;
    canvas.height = rows;
    scale = Math.min(width / (login && width > 800 ? 1190 : 690), height / 565);
    return true;
  }

  const center = () => width * (login && width > 800 ? .305 : .49);
  const anchor = () => {
    const { left, top } = canvas.getBoundingClientRect();
    return { left, top, x: left + center(), y: top + height * .5, scale };
  };
  function recolor() {
    const style = getComputedStyle(canvas);
    colors = Object.fromEntries(['jade', 'jade-lit', 'jade-edge', 'jade-deep', 'engraving', 'glint', 'ink', 'shade']
      .map(key => [key, style.getPropertyValue('--' + key).trim()]));
    stamps.clear();
  }

  const motifPath = (person?: Person) => {
    const key = person ? person.position + (person.dominator ? '_君主' : '') : '三兔';
    return motifs['../assets/' + key + '.png'];
  };

  async function prepare(person?: Person) {
    const path = motifPath(person);
    if (!path || decoded.has(path)) return;
    const source = new Image();
    source.src = path;
    requested.add(path);
    try {
      await source.decode();
      decoded.set(path, source);
    } catch {
      // The text and slab remain usable when an optional print cannot decode.
    }
  }

  // Tint only the original transparent print. A missing ordinary emblem must never imply sovereignty.
  function stamp(person?: Person) {
    const path = motifPath(person);
    if (!path) return;
    const image = decoded.get(path);
    if (!image) {
      if (requested.has(path)) return;
      requested.add(path);
      const source = new Image();
      source.src = path;
      void source.decode().then(() => {
        decoded.set(path, source);
        invalidate();
      }).catch(() => { /* The name remains accessible without a print. */ });
      return;
    }
    if (!stamps.has(path)) {
      const stamp = document.createElement('canvas');
      stamp.width = stamp.height = 768;
      const c = stamp.getContext('2d')!;
      c.drawImage(image, 0, 0, 768, 768);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = colors.engraving;
      c.fillRect(0, 0, 768, 768);
      stamps.set(path, stamp);
    }
    return stamps.get(path);
  }

  // Project the three axes once per frame. The same basis places ink, slab edges and DOM hit targets.
  function draw(position: number, people: Person[], buttons: HTMLCollection, tilt: number, lift: number,
    idle: number, phase: number, lifts: Map<number, number>, destination: number, swapping: boolean, progress: number) {
    if (!width || !height) return;
    const yaw = .43 + tilt * .03;
    camera.position.set(0, 780 + tilt * 46, 620);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    // Axis vectors need relative depth; the projected origin moves as the camera tilts.
    const origin = new Vector3().project(camera);
    const project = (x: number, y: number, z: number) => new Vector3(x, y, z).applyAxisAngle(
      new Vector3(0, 1, 0), -yaw).project(camera).sub(origin);
    const u = project(1, 0, 0), v = project(0, 0, 1), up = project(0, 1, 0);
    const midX = center();
    const midY = height * .5;
    const originY = midY + scale * 54;
    const unit = scale * pixel;
    const axisX = u.x * scale, axisY = -u.y * scale;
    const count = Math.ceil((width / scale + half) / pitch);
    const anchor = Math.round(position * 7);
    // Keep one visible slot per person, including on either side of the wrap.
    const n = people.length;
    if (position !== lastPosition) travel = Math.sign(position - lastPosition);
    lastPosition = position;
    const personAt = (slot: number) => ((slot % n) + n) % n;
    const slotOf = (i: number) => {
      if (n <= 1) return i;
      const offset = (position - i) / n;
      // On an exact tie, keep the neighbour on the side it approached from.
      return i + n * (Number.isInteger(offset + .5) && travel > 0 ? Math.floor(offset) : Math.round(offset));
    };
    const previewLift = (slot: number, weight: number) => {
      const i = personAt(slot);
      return lifts.size && slotOf(i) === slot ? (1 - weight) * 18 * (lifts.get(i) ?? 0) : 0;
    };
    const groupHeight = (delta: number) => {
      const t = clamp(1 - Math.abs(delta));
      return lift * t * t * (3 - 2 * t);
    };
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const slabs = [];
    for (let i = anchor - count; i <= anchor + count; i++) {
      const group = Math.round(i / 7);
      const column = i - group * 7;
      const delta = group - position;
      const x = (i - position * 7) * pitch;
      const left = midX + axisX * x;
      if (left < -scale * 190 || left > width + scale * 190) continue;
      const weight = groupHeight(delta);
      const wave = (1 - weight) * (19 * Math.cos(x / 90 + tilt) + 29 * Math.sin(x / 152 - tilt));
      const drift = idle * (1 - weight) * (10 * Math.sin(phase - x / 105) + 4 * Math.sin(.53 * phase + x / 72));
      const rise = 80 * weight + wave + drift + previewLift(group, weight);
      const top = originY + axisY * x - rise * up.y * scale;
      const light = .07 * Math.sin(i * 1.22) + .24 * (1 - weight);
      slabs.push({ group, column, delta, left, top, weight, light, rise });
    }

    const transform = (x: number, y: number) =>
      ctx.setTransform(unit * u.x, -unit * u.y, unit * v.x, -unit * v.y, x * pixel, y * pixel);
    const grad = (a: number, b: number, c: number, d: number, stops: [number, string][]) => {
      const g = ctx.createLinearGradient(a, b, c, d);
      for (const [n, color] of stops) g.addColorStop(n, color);
      return g;
    };
    const { jade, 'jade-lit': lit, 'jade-deep': deep, 'jade-edge': edge, glint, shade } = colors;
    const face = grad(-22, 0, 22, 0, [[0, lit], [.08, lit], [.62, jade], [.94, jade], [1, edge]]);
    const bevel = grad(-22, 0, 22, 0, [[0, edge], [.14, jade], [.8, edge], [1, deep]]);
    const gleam = grad(0, -half, 0, half, [[0, glint], [.52, 'transparent'], [.92, shade], [1, 'transparent']]);
    const selected = Math.round(position);
    const emblem = login ? stamp() : stamp(people[personAt(selected)]);
    const previous = progress < 1 ? stamp() : undefined;
    const inkIn = clamp((progress - .42) / .46);
    const cast = (weight: number) => {
      ctx.shadowColor = shade;
      ctx.fillStyle = deep;
      ctx.shadowBlur = (15 + weight * 13) * unit;
      ctx.shadowOffsetX = (5 + weight * 12) * unit;
      ctx.shadowOffsetY = (20 + weight * 9) * unit;
      ctx.fillRect(-21.5, -half, 43, 2 * half);
    };

    // With this camera the right-hand slot is always nearer along a shared sightline.
    for (const [index, { group, column, delta, left, top, weight, light, rise }] of slabs.entries()) {
      transform(left, top);
      const depth = 11 + weight * 4;
      ctx.save();
      cast(weight);
      ctx.restore();
      // Vertical thickness is projected along world Y, never a screen-space offset to the side.
      const d = depth / (u.x * v.y - v.x * u.y);
      const dx = v.x * d, dy = -u.x * d;
      ctx.fillStyle = bevel;
      ctx.beginPath();
      ctx.moveTo(-21.5, half - 1);
      ctx.lineTo(21.5, half - 1);
      ctx.lineTo(21.5 + dx, half + dy);
      ctx.lineTo(-21.5 + dx, half + dy);
      ctx.fill();
      ctx.fillStyle = edge;
      ctx.beginPath();
      ctx.moveTo(21, -half);
      ctx.lineTo(21, half);
      ctx.lineTo(21.5 + dx, half + dy);
      ctx.lineTo(21.5 + dx, -half + dy);
      ctx.fill();
      ctx.fillStyle = face;
      ctx.fillRect(-21.5, -half, 43, 2 * half);
      ctx.fillStyle = edge;
      ctx.globalAlpha = clamp(light);
      ctx.fillRect(-21.5, -half, 43, 2 * half);
      ctx.globalAlpha = .58;
      ctx.fillStyle = gleam;
      ctx.fillRect(-21.5, -half, 43, 2 * half);
      ctx.globalAlpha = 1;
      ctx.fillStyle = glint;
      ctx.fillRect(-21.5, -half, 43, 1.8);
      ctx.fillRect(-21.5, half - 1, 43, 1);
      for (const y of [-half + 39, half - 39]) {
        ctx.fillStyle = shade;
        ctx.fillRect(-21.5, y, 43, 2);
        ctx.fillStyle = glint;
        ctx.fillRect(-21.5, y + 2, 43, 1.6);
      }
      // Each strip trades its own ink once, without superimposing two full seals.
      const fade = clamp((progress - .2 - (column + 3) * .055) / .32);
      const opening = fade < .5;
      const print = opening ? previous : emblem;
      if (group === selected && print) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-21.2, -half, 42.4, 2 * half);
        ctx.clip();
        ctx.globalAlpha = clamp(1 - 2 * Math.abs(delta)) * lift * Math.abs(2 * fade - 1);
        const size = login || opening ? 287 : 244;
        ctx.drawImage(print, -column * pitch - size / 2, -size / 2 - (login || opening ? 0 : 26), size, size);
        ctx.restore();
      }
      const personIndex = personAt(group);
      if (!login && people[personIndex] && slotOf(personIndex) === group) {
        const name = people[personIndex].displayName;
        ctx.fillStyle = colors.ink;
        ctx.textAlign = 'center';
        // Each face owns its portion of the inscription, just like the print above it.
        if (weight > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(-21.5, -half, 43, 2 * half);
          ctx.clip();
          ctx.globalAlpha = weight * inkIn;
          ctx.font = '30px ' + nameFont;
          ctx.fillText(name, -column * pitch, people[personIndex].position ? 163 : 12, span - 22);
          ctx.restore();
        }
        if (column === -2 * Math.sign(delta)) {
          ctx.globalAlpha = (1 - weight) * .84 * lift * inkIn;
          const letters = Array.from(name);
          const step = Math.min(35, 332 / letters.length);
          ctx.font = Math.min(28, step) + 'px ' + nameFont;
          letters.forEach((ch, i) => ctx.fillText(ch, 0, (i - (letters.length - 1) / 2) * step));
          ctx.globalAlpha = 1;
        }
      }
      // Only the exposed gap below the raised edge lets its soft shadow reach this face.
      const prev = slabs[index - 1];
      if (prev) {
        const thickness = 11 + prev.weight * 4;
        const gap = (prev.rise - rise) * up.y - thickness;
        if (gap <= 0) continue;
        ctx.save();
        ctx.beginPath();
        ctx.rect(-21.5, -half, 43, 2 * half);
        ctx.clip();
        ctx.globalAlpha = clamp(gap / thickness);
        transform(prev.left, prev.top);
        cast(prev.weight);
        ctx.restore();
      }
    }
    for (let i = 0; i < buttons.length; i++) {
      const button = buttons[i] as HTMLElement;
      const slot = slotOf(i);
      const shift = (slot - position) * span;
      const x = midX + shift * axisX;
      const weight = groupHeight(slot - position);
      const y = originY + shift * axisY - (weight * 80 + previewLift(slot, weight)) * up.y * scale;
      button.style.pointerEvents = swapping ? 'none' : '';
      button.dataset.direction = String(Math.sign(slot - destination));
      button.style.transform = 'matrix(' + [axisX, axisY, v.x * scale, -v.y * scale, x, y].join(',') + ') translate(-50%,-50%)';
    }
  }

  return { draw, resize, recolor, prepare, anchor, stride: () => span * scale };
}
