import { createContext, useContext, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Person } from '../lib/types';
import { createScene } from './reliefScene';

// A short-lived handoff between the access scene and the first loaded rack.
export interface Pose {
  x: number; y: number; scale: number; tilt: number; lift: number; phase: number; idle: number;
}
export const ReliefOrigin = createContext<RefObject<Pose | null> | null>(null);

interface Props {
  people?: Person[];
  index?: number;
  onSelect?: (person: Person, direction?: number) => void;
  register?: boolean;
  direction?: number;
}

export function Relief({ people, index = 0, onSelect, register, direction = 0 }: Props) {
  const origin = useContext(ReliefOrigin);
  const root = useRef<HTMLDivElement>(null);
  const sync = useRef<() => void>(null);
  const state = useRef({ people, index, onSelect, register, direction });
  const login = !people;
  const suppress = useRef(false);

  useLayoutEffect(() => {
    state.current = { people, index, onSelect, register, direction };
    sync.current?.();
  }, [people, index, onSelect, register, direction]);

  useLayoutEffect(() => {
    const el = root.current!;
    const targets = el.lastElementChild!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let items = state.current.people;
    let position = state.current.index, destination = position;
    const start = !reduce.matches ? origin?.current : null;
    if (origin) origin.current = null;
    let tilt = start?.tilt ?? 0, pointer = 0, lift = start?.lift ?? 0, last = 0, frame = 0;
    let wheel = 0, wheelTime = 0, idle = start?.idle ?? 0, phase = start?.phase ?? 0, wake = 0;
    let hovered = -1, swap = false;
    let entrance: Animation | undefined;
    const duration = 540;
    const lifts = new Map<number, number>();
    let drag: { id: number; x: number; y: number; start: number; time: number; velocity: number } | undefined;
    let disposed = false, visible = true, activeAt = performance.now();
    const wrap = (n: number) => {
      const count = items?.length || 1;
      return ((n % count) + count) % count;
    };
    const request = () => {
      if (!disposed && visible && !document.hidden && !frame) frame = requestAnimationFrame(paint);
    };
    const scene = createScene(el.querySelector('canvas')!, login, request);
    const interact = () => {
      activeAt = performance.now();
      clearTimeout(wake);
      request();
    };
    function paint(time: number) {
      frame = 0;
      const dt = Math.max(0, Math.min(48, time - last));
      last = time;
      const approach = (from: number, to: number, ms: number) =>
        reduce.matches || Math.abs(to - from) < .0005 ? to : to + (from - to) * Math.exp(-dt / ms);
      const targetTilt = reduce.matches ? 0 : pointer + (state.current.register ? .7 : 0);
      const delay = activeAt + 2500 - time;
      const resting = !login && !reduce.matches && !drag && delay <= 0;
      idle = login ? 0 : approach(idle, resting ? 1 : 0, resting ? 800 : 280);
      phase += dt * .00087 * idle;
      if (!drag) position = approach(position, destination, 95);
      if (swap && lift < .16) {
        items = state.current.people;
        position = destination = state.current.index;
        swap = false;
      }
      tilt = approach(tilt, targetTilt, 160);
      let moving = false;
      for (const [i, amount] of lifts) {
        const target = hovered === i && !drag && !reduce.matches ? 1 : 0;
        const next = approach(amount, target, 85);
        if (next !== target) moving = true;
        if (next || target) lifts.set(i, next);
        else lifts.delete(i);
      }
      if (reduce.matches) entrance?.finish();
      const rawProgress = entrance ? Math.min(1, Number(entrance.currentTime) / duration) : 1;
      const progress = rawProgress >= .92 ? 1 : rawProgress / .92;
      lift = login && progress >= 1 ? 1 : approach(lift, swap ? 0 : 1, swap ? 65 : 135);
      scene.draw(position, items ?? [], targets.children, tilt, lift, idle, phase, lifts, destination, swap, progress);
      if (progress < 1 || (!drag && position !== destination) || lift !== 1 || tilt !== targetTilt || moving || idle > 0 || resting) {
        request();
      } else if (!reduce.matches && !drag && !disposed) {
        clearTimeout(wake);
        wake = window.setTimeout(request, Math.max(1, delay));
      }
    }
    sync.current = () => {
      const next = state.current;
      hovered = -1;
      if (items !== next.people) {
        lifts.clear();
        wheel = 0;
        swap = !reduce.matches && !!items?.length && items[0].position !== next.people?.[0]?.position;
        if (!swap) {
          items = next.people;
          position = destination = next.index;
        }
      } else {
        swap = false;
        const count = items?.length || 1;
        const delta = next.index - wrap(destination);
        if (delta) {
          const nearest = Math.abs(delta) > count / 2 ? delta - Math.sign(delta) * count : delta;
          destination += count === 2 && next.direction ? next.direction : nearest;
        }
      }
      drag = undefined;
      interact();
    };
    const resize = new ResizeObserver(([entry]) => {
      if (!scene.resize(entry.devicePixelContentBoxSize?.[0])) return;
      cancelAnimationFrame(frame);
      paint(performance.now());
    });
    const theme = new MutationObserver(() => { scene.recolor(); request(); });
    resize.observe(el, !login && 'devicePixelContentBoxSize' in ResizeObserverEntry.prototype
      ? { box: 'device-pixel-content-box' } : undefined);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    scene.resize();
    scene.recolor();
    if (start && !login) {
      const end = scene.anchor();
      const ratio = start.scale / end.scale;
      const x = start.x - end.left - (end.x - end.left) * ratio;
      const y = start.y - end.top - (end.y - end.top) * ratio;
      el.dataset.entering = 'true';
      entrance = el.animate([
        { transform: `translate(${x}px, ${y}px) scale(${ratio})` },
        { transform: 'none' },
      ], { duration, easing: 'cubic-bezier(.32,0,.18,1)' });
      entrance.onfinish = () => { delete el.dataset.entering; };
    }
    const prepared = scene.prepare(login ? undefined : items?.[position]);
    if (login) {
      void prepared.then(() => {
        if (disposed) return;
        el.closest('.access-page')?.setAttribute('data-scene-ready', 'true');
        paint(performance.now());
        void document.fonts.ready.then(request);
      });
    } else {
      paint(performance.now());
      void prepared.then(() => { if (!disposed) request(); });
      void document.fonts.ready.then(request);
    }

    const down = (e: PointerEvent) => {
      suppress.current = false;
      if (login || !e.isPrimary || e.button !== 0 || !items || items.length < 2 || swap) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: position, time: e.timeStamp, velocity: 0 };
      wheel = 0;
      hovered = -1;
      interact();
    };
    const move = (e: PointerEvent) => {
      if (drag && drag.id === e.pointerId) {
        const dx = drag.x - e.clientX;
        if (!suppress.current && (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - drag.y))) return;
        suppress.current = true;
        el.setPointerCapture(e.pointerId);
        const next = drag.start + dx / scene.stride();
        const dt = Math.max(8, e.timeStamp - drag.time);
        drag.velocity = .35 * drag.velocity + .65 * (next - position) / dt;
        drag.time = e.timeStamp;
        position = destination = next;
      } else if (e.pointerType === 'mouse') {
        pointer = e.clientX / window.innerWidth * 2 - 1;
        const button = (e.target as Element).closest?.('.specimen');
        hovered = button && targets.contains(button) ? Array.prototype.indexOf.call(targets.children, button) : -1;
        if (hovered >= 0 && !lifts.has(hovered)) lifts.set(hovered, 0);
      }
      interact();
    };
    const release = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (suppress.current && e.type === 'pointerup') {
        const momentum = !reduce.matches && e.timeStamp - drag.time < 85 ? Math.max(-.42, Math.min(.42, drag.velocity * 85)) : 0;
        const delta = destination - drag.start;
        destination = Math.round(destination + momentum);
        if (Math.abs(delta) > .22 && destination === Math.round(drag.start)) destination += Math.sign(delta);
        const person = items?.[wrap(destination)];
        if (person) state.current.onSelect?.(person);
      } else if (suppress.current) {
        const count = items?.length || 1;
        destination = state.current.index + Math.round((drag.start - state.current.index) / count) * count;
      }
      drag = undefined;
      interact();
    };
    const scroll = (e: WheelEvent) => {
      if (e.ctrlKey || drag || swap || !items || items.length < 2) return;
      const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) *
        (e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 100 : 1);
      e.preventDefault();
      if (e.timeStamp - wheelTime > 180 || delta * wheel < 0) wheel = 0;
      wheelTime = e.timeStamp;
      wheel += Math.sign(delta) * Math.min(Math.abs(delta), 100);
      if (Math.abs(wheel) < 80) return;
      hovered = -1;
      destination += Math.sign(wheel);
      wheel = 0;
      state.current.onSelect?.(items[wrap(destination)]);
      interact();
    };
    const resume = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      last = performance.now();
      interact();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      resume();
    });
    observer.observe(el);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('keydown', interact);
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    el.addEventListener('wheel', scroll, { passive: false });
    reduce.addEventListener('change', request);
    return () => {
      if (origin && login) origin.current = { ...scene.anchor(), tilt, lift, phase, idle };
      if (login) el.closest('.access-page')?.removeAttribute('data-scene-ready');
      entrance?.cancel();
      disposed = true;
      sync.current = null;
      clearTimeout(wake);
      observer.disconnect();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('keydown', interact);
      cancelAnimationFrame(frame);
      resize.disconnect();
      theme.disconnect();
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      el.removeEventListener('wheel', scroll);
      reduce.removeEventListener('change', request);
    };
  }, [login, origin]);

  return (
    <div className={login ? 'relief relief--access' : 'relief specimen-rack'} ref={root}>
      <canvas aria-hidden="true" />
      <div className="relief-targets">
        {people?.map((person, i) => (
          <button
            key={person._id}
            type="button"
            className="specimen"
            tabIndex={i === index ? 0 : -1}
            data-person={person.id}
            aria-pressed={i === index}
            aria-label={[person.displayName, person.title, person.position].filter(Boolean).join(' · ')}
            onClick={event => {
              if (!event.detail || !suppress.current) onSelect?.(person, Number(event.currentTarget.dataset.direction));
            }}
          />
        ))}
      </div>
    </div>
  );
}
