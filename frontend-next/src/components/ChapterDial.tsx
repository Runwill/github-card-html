import { useLayoutEffect, useRef } from 'react';
import { usePreferences } from '../context/PreferencesContext';
import type { Chapter } from '../lib/types';

const turn = Math.PI * 2;

function readingInset(section: HTMLElement) {
  return parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
    + parseFloat(getComputedStyle(section).scrollMarginTop) + 1;
}

// A flat engraved dial. Keep the light fixed while the scale turns with the document.
function engrave(canvas: HTMLCanvasElement, chapters: Chapter[], radius: number) {
  const size = Math.ceil(2 * radius * Math.min(2.5, Math.max(1.5, devicePixelRatio)));
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.translate(size / 2, size / 2);
  c.scale(size / 800, size / 800);
  const style = getComputedStyle(canvas);
  const color = (name: string) => style.getPropertyValue('--' + name).trim();
  const ink = color('engraving'), gleam = color('glint'), shade = color('shade');
  const circle = (r: number, width: number, fill: string) => {
    c.strokeStyle = fill;
    c.lineWidth = width;
    c.beginPath();
    c.arc(0, 0, r, 0, turn);
    c.stroke();
  };

  for (const r of [168, 177, 298, 307, 326, 390, 396]) {
    circle(r - 1, 1.6, shade);
    circle(r + 1, 2, gleam);
  }
  // Stagger the carved grain across adjacent tracks.
  const sprout = new Path2D('M-3.5 -10 C-4 -5 5 -6 5 0 A5 5 0 1 1 -2 -4 C2 -5 4 1 0 2');
  for (let row = 0; row < 5; row++) {
    const r = 190 + row * 24;
    const count = Math.round(turn * r / 27);
    c.save();
    c.globalAlpha = .68;
    for (let i = 0; i < count; i++) {
      c.rotate(turn / count);
      c.save();
      c.translate(r, 0);
      c.rotate(-.8);
      c.lineWidth = 2.4;
      c.strokeStyle = shade;
      c.stroke(sprout);
      c.translate(-1.6, 1.3);
      c.strokeStyle = gleam;
      c.stroke(sprout);
      c.restore();
    }
    c.restore();
  }

  // Sparse collections still need intermediate marks while dragging between entries.
  if (chapters.length < 60) {
    const divisions = Math.ceil(100 / chapters.length);
    c.save();
    c.fillStyle = ink;
    c.globalAlpha = .45;
    for (let i = 0; i < chapters.length * divisions; i++) {
      if (i % divisions) c.fillRect(362, -.7, 17, 1.4);
      c.rotate(turn / (chapters.length * divisions));
    }
    c.restore();
  }
  chapters.forEach((chapter, i) => {
    c.save();
    c.rotate(i * turn / chapters.length);
    const major = chapter.level <= 2;
    c.fillStyle = chapter.level === 1 ? color('accent') : ink;
    c.globalAlpha = major ? 1 : .53;
    c.fillRect(major ? 339 : 362, major ? -1.5 : -.7, major ? 40 : 17, major ? 3 : 1.4);
    if (major) c.fillRect(316, -2, 5, 5);
    c.restore();
  });
}

export function ChapterDial({ chapters, count, onPosition }: {
  chapters: Chapter[]; count: number; onPosition: (index: number) => void;
}) {
  const { theme, t } = usePreferences();
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const rail = ref.current!.parentElement!.parentElement!;
    const observer = new ResizeObserver(() => {
      const w = rail.clientWidth, h = rail.clientHeight;
      const radius = Math.max(.58 * w, h * .65);
      const reach = Math.min(w * .54, Math.max(w * .36, w - 188));
      rail.style.setProperty('--dial-radius', radius + 'px');
      rail.style.setProperty('--dial-reach', reach + 'px');
      rail.querySelectorAll<HTMLElement>('.index-row').forEach(item => {
        const y = item.offsetTop + item.offsetHeight / 2 - h / 2;
        item.style.setProperty('--bend', Math.sqrt(Math.max(0, radius ** 2 - y ** 2)) - radius + 'px');
      });
    });
    observer.observe(rail);
    return () => observer.disconnect();
  }, [count]);

  useLayoutEffect(() => {
    const dial = ref.current!;
    const container = dial.parentElement!;
    const article = document.querySelector<HTMLElement>('.manual-article')!;
    const sections = Array.from(article.querySelectorAll<HTMLElement>('.chapter'));
    let stops: number[] = [];
    let frame = 0;
    let position = 0;
    let radius = 0;
    let start: { y: number; step: number } | null = null;
    const angle = turn / chapters.length;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      let i = 0;
      while (i + 1 < stops.length && stops[i + 1] <= y) i++;
      const atPageEnd = y + window.innerHeight >= document.documentElement.scrollHeight - 2;
      if (atPageEnd) i = stops.length - 1;
      const length = (stops[i + 1] ?? stops[i]) - stops[i];
      position = i + (length > 0 ? Math.max(0, (y - stops[i]) / length) : 0);
      dial.style.setProperty('--reading-angle', -position * angle + 'rad');
      dial.setAttribute('aria-valuenow', String(i + 1));
      dial.setAttribute('aria-valuetext', chapters[i].text);
      onPosition(i);
      container.closest('.index-rail')!.querySelector('.dial-number')!.textContent = String(i + 1).padStart(3, '0');
    };
    const measure = () => {
      radius = dial.offsetWidth / 2;
      if (!radius) return;
      engrave(dial, chapters, radius);
      // A transformed article can be mid-entrance when the observer first runs.
      const inset = readingInset(sections[0]);
      let origin = 0;
      for (let parent: HTMLElement | null = article; parent; parent = parent.offsetParent as HTMLElement | null) {
        origin += parent.offsetTop;
      }
      stops = sections.map(el => Math.max(0, origin + el.offsetTop - inset));
      update();
    };
    const seek = (step: number) => {
      const value = Math.max(0, Math.min(step, stops.length - 1));
      const i = Math.floor(value);
      window.scrollTo(0, Math.ceil(stops[i] + ((stops[i + 1] ?? stops[i]) - stops[i]) * (value - i)));
    };
    const down = (e: PointerEvent) => {
      if (e.button || !e.isPrimary) return;
      dial.setPointerCapture(e.pointerId);
      start = { y: e.clientY, step: position };
    };
    const move = (e: PointerEvent) => {
      const stepSize = Math.min(radius * angle, radius / 5);
      if (start && dial.hasPointerCapture(e.pointerId) && stepSize) seek(start.step + (start.y - e.clientY) / stepSize);
    };
    const up = () => { start = null; };
    const key = (e: KeyboardEvent) => {
      const step = Math.floor(position);
      const targets: Record<string, number> = {
        ArrowDown: step + 1, ArrowRight: step + 1, ArrowUp: step - 1, ArrowLeft: step - 1,
        Home: 0, End: chapters.length - 1,
      };
      if (Object.hasOwn(targets, e.key)) {
        e.preventDefault();
        seek(targets[e.key]);
      }
    };
    const scroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    const observer = new ResizeObserver(measure);
    observer.observe(dial);
    observer.observe(article);
    window.addEventListener('scroll', scroll, { passive: true });
    dial.addEventListener('pointerdown', down);
    dial.addEventListener('pointermove', move);
    dial.addEventListener('lostpointercapture', up);
    dial.addEventListener('keydown', key);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scroll);
      dial.removeEventListener('pointerdown', down);
      dial.removeEventListener('pointermove', move);
      dial.removeEventListener('lostpointercapture', up);
      dial.removeEventListener('keydown', key);
    };
  }, [chapters, theme, onPosition]);

  return (
    <div className="chapter-dial">
      <canvas ref={ref} tabIndex={0} role="slider" aria-label={t('rules.toc')}
        aria-orientation="vertical" aria-valuemin={1} aria-valuemax={chapters.length} />
      <div className="dial-cursor" aria-hidden="true"></div>
    </div>
  );
}
