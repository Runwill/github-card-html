import { type RefObject, useLayoutEffect, useRef } from 'react';
import { usePreferences } from '../context/PreferencesContext';
import type { Chapter } from '../lib/types';

const turn = Math.PI * 2;
const marks = import.meta.glob('../assets/*.png', { eager: true, import: 'default' }) as Record<string, string>;
const seals = { 赤: '朱雀', 青: '青龙', 白虎: '白虎_君主', 玄武: '玄武_君主' };

// Allow a pixel of rounding when deciding which heading has crossed the reading line.
const readingTolerance = 1;
function readingInset(section: HTMLElement) {
  return parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
    + parseFloat(getComputedStyle(section).scrollMarginTop) + readingTolerance;
}

// The article translates on entry. Its layout position, unlike its visual
// bounding box, is stable from the first frame.
function articleTop(article: HTMLElement) {
  let top = 0;
  for (let parent: HTMLElement | null = article; parent; parent = parent.offsetParent as HTMLElement | null) {
    top += parent.offsetTop;
  }
  return top;
}

export function scrollToHeading(section: HTMLElement, definition?: HTMLElement | null) {
  const article = section.closest<HTMLElement>('.manual-article')!;
  const top = articleTop(article) + (definition
    ? definition.getBoundingClientRect().top - article.getBoundingClientRect().top
      + (definition.offsetHeight - window.innerHeight + parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)) / 2
    : section.offsetTop - readingInset(section) + readingTolerance);
  window.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  definition?.focus({ preventScroll: true });
}

// A flat engraved dial. Keep the light fixed while the scale turns with the document.
export function engrave(canvas: HTMLCanvasElement, radius: number, chapters?: Chapter[]) {
  const size = Math.ceil(2 * radius * Math.min(2.5, Math.max(1.5, devicePixelRatio)));
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.translate(size / 2, size / 2);
  c.scale(size / 800, size / 800);
  const style = getComputedStyle(canvas);
  const color = (name: string) => style.getPropertyValue('--' + name).trim();
  const ink = color('engraving'), gleam = color('glint'), shade = color('shade');
  if (!chapters) {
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
    return;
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

export type AdvanceChapter = (indices: number[], current: number, direction: number) => void;

export function ChapterDial({ chapters, scale, skills, searching, count, emblem, advance, onPosition, onRest }: {
  advance: RefObject<AdvanceChapter | null>;
  chapters: Chapter[]; scale: Chapter[]; skills: boolean; searching: boolean;
  count: number; emblem: string; onPosition: (index: number) => void;
  onRest: (index: number) => void;
}) {
  const { theme, t } = usePreferences();
  const ref = useRef<HTMLCanvasElement>(null);
  const ticks = useRef<HTMLCanvasElement>(null);
  const rotation = useRef(0);
  const painted = useRef<{ radius: number; scale: Chapter[]; theme: string } | null>(null);

  useLayoutEffect(() => {
    const dial = ref.current!;
    const rail = dial.closest<HTMLElement>('.index-rail__list')!;
    const observer = new ResizeObserver(() => {
      const radius = dial.offsetWidth / 2;
      const h = rail.clientHeight;
      const last = painted.current;
      if (radius && (radius !== last?.radius || theme !== last.theme || scale !== last.scale)) {
        painted.current = { radius, scale, theme };
        engrave(dial, radius);
        engrave(ticks.current!, radius, scale);
      }
      if (skills || searching) return;
      rail.querySelectorAll<HTMLElement>('.chapter-slips .index-row').forEach(item => {
        const y = item.offsetTop + item.offsetHeight / 2 - h / 2;
        item.style.setProperty('--bend', Math.sqrt(Math.max(0, radius ** 2 - y ** 2)) - radius + 'px');
      });
    });
    observer.observe(rail);
    return () => observer.disconnect();
  }, [count, scale, theme, skills, searching]);

  useLayoutEffect(() => {
    const dial = ref.current!;
    const container = dial.parentElement!;
    if (skills) {
      dial.removeAttribute('aria-valuenow');
      dial.removeAttribute('aria-valuetext');
    }
    if (!chapters.length) return;
    const article = document.querySelector<HTMLElement>('.manual-article')!;
    const sections = Array.from(article.querySelectorAll<HTMLElement>('.chapter'));
    let stops: number[] = [];
    let frame = 0;
    let restTimer = 0;
    let target: number | undefined;
    let glide = 0, last = 0, yFloat = 0, velocity = 0;
    let resting = -1;
    let position = 0;
    let radius = 0;
    let start: { y: number; step: number } | null = null;
    const angle = turn / chapters.length;
    let base: number | undefined;
    const update = () => {
      frame = 0;
      if (!stops.length) return;
      const y = window.scrollY;
      let i = 0;
      while (i + 1 < stops.length && stops[i + 1] <= y) i++;
      const atPageEnd = y + window.innerHeight >= document.documentElement.scrollHeight - 2;
      if (atPageEnd) i = stops.length - 1;
      const length = (stops[i + 1] ?? stops[i]) - stops[i];
      position = i + (length > 0 ? Math.max(0, (y - stops[i]) / length) : 0);
      if (!skills) {
        // On return take the nearest equivalent turn, then track the whole document continuously.
        base ??= Math.round((rotation.current + position * angle) / turn) * turn;
        rotation.current = base - position * angle;
        container.style.setProperty('--reading-angle', rotation.current + 'rad');
        dial.setAttribute('aria-valuenow', String(i + 1));
        dial.setAttribute('aria-valuetext', chapters[i].text);
      }
      onPosition(target ?? i);
      if (skills) {
        // The index tracks every stop. Only the first measurement and a pause change the imprint.
        window.clearTimeout(restTimer);
        const rest = () => {
          resting = i;
          onRest(i);
        };
        if (resting < 0) rest();
        else if (resting !== i) restTimer = window.setTimeout(rest, 140);
      }
    };
    const measure = () => {
      radius = dial.offsetWidth / 2;
      if (!radius) return;
      const inset = readingInset(sections[0]);
      const origin = articleTop(article);
      stops = sections.map(el => Math.max(0, origin + el.offsetTop - inset));
      update();
    };
    const seek = (step: number) => {
      const value = Math.max(0, Math.min(step, stops.length - 1));
      const i = Math.floor(value);
      window.scrollTo(0, Math.ceil(stops[i] + ((stops[i + 1] ?? stops[i]) - stops[i]) * (value - i)));
    };
    const cancel = () => {
      if (target === undefined) return;
      cancelAnimationFrame(glide);
      target = undefined;
      scroll();
    };
    const interrupt = (event: WheelEvent) => { if (!event.defaultPrevented) cancel(); };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const travel = (now: number) => {
      if (target === undefined) return;
      const top = stops[target] > 0 ? Math.round(stops[target] + readingTolerance) : 0;
      const end = Math.min(top, document.documentElement.scrollHeight - innerHeight);
      // A critically damped trajectory retains velocity when the next notch moves the goal.
      const dt = Math.max(0, now - last);
      last = now;
      const offset = yFloat - end;
      const rate = .026;
      const decay = Math.exp(-rate * dt);
      const slope = velocity + rate * offset;
      yFloat = end + (offset + slope * dt) * decay;
      velocity = (velocity - rate * slope * dt) * decay;
      if (reduce.matches || (yFloat - end) * Math.sign(offset) < 1.25) {
        window.scrollTo({ top: end, behavior: 'instant' });
        target = undefined;
        scroll();
        return;
      }
      window.scrollTo({ top: yFloat, behavior: 'instant' });
      glide = requestAnimationFrame(travel);
    };
    advance.current = (indices, current, direction) => {
      const pending = target === undefined ? -1 : indices.indexOf(target);
      const next = indices[(pending < 0 ? current : pending) + direction];
      if (next === undefined || stops[next] === undefined) return;
      if (target === undefined) {
        yFloat = window.scrollY;
        last = performance.now();
        glide = requestAnimationFrame(travel);
      }
      if (target === undefined || velocity * (stops[next] - yFloat) <= 0) velocity = 0;
      target = next;
      onPosition(next);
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
    window.addEventListener('wheel', interrupt, { passive: true });
    window.addEventListener('pointerdown', cancel, true);
    window.addEventListener('keydown', cancel, true);
    if (!skills) {
      dial.addEventListener('pointerdown', down);
      dial.addEventListener('pointermove', move);
      dial.addEventListener('lostpointercapture', up);
      dial.addEventListener('keydown', key);
    }
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(glide);
      advance.current = null;
      window.removeEventListener('wheel', interrupt);
      window.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('keydown', cancel, true);
      window.clearTimeout(restTimer);
      window.removeEventListener('scroll', scroll);
      dial.removeEventListener('pointerdown', down);
      dial.removeEventListener('pointermove', move);
      dial.removeEventListener('lostpointercapture', up);
      dial.removeEventListener('keydown', key);
    };
  }, [chapters, skills, advance, onPosition, onRest]);

  return (
    <div className="chapter-dial" inert={searching}>
      <div className="dial-stone">
        <canvas ref={ref} aria-hidden={skills || undefined} {...(!skills && {
          tabIndex: 0, role: 'slider', 'aria-label': t('rules.toc'), 'aria-orientation': 'vertical' as const,
          'aria-valuemin': 1, 'aria-valuemax': chapters.length,
        })} />
        <canvas className="dial-ticks" ref={ticks} aria-hidden="true" />
        <div className="dial-imprint" aria-hidden="true">
          {Object.entries(seals).map(([key, name]) => (
            <i key={key} data-active={key === emblem} style={{ maskImage: 'url(' + marks['../assets/' + name + '.png'] + ')' }} />
          ))}
        </div>
      </div>
      <div className="dial-cursor" aria-hidden="true" />
    </div>
  );
}
