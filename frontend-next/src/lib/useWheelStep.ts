import { useLayoutEffect, useRef } from 'react';

type Step = (direction: number) => void;

// Keep one gesture across re-renders, even when the action changes the route.
export function useWheelStep<T extends HTMLElement = HTMLDivElement>(step: Step | null, mode: 'switch' | 'browse' = 'switch') {
  const ref = useRef<T>(null);
  const gesture = useRef({ time: -Infinity, sum: 0, last: -Infinity, direction: 0 });

  // Several controls mount conditionally (data, search results, reader drawer).
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !step) return;
    const wheel = (event: WheelEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
          !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [inert]')) return;
      event.preventDefault();
      const browse = mode === 'browse';
      const threshold = browse && Math.abs(event.deltaY) < 40 ? 80 : 40;
      const amount = event.deltaMode === 0 ? Math.abs(event.deltaY) : threshold;
      const direction = Math.sign(event.deltaY);
      const g = gesture.current;
      const gap = event.timeStamp - g.time;
      const reverse = direction !== g.direction;
      g.time = event.timeStamp;
      g.direction = direction;
      if (reverse || gap > 150) g.sum = 0;
      // A lazy view may pause a trackpad gesture mid-flight. Ignore its small tail,
      // but let a new notch or a reversal through without waiting for the view.
      if (!browse && !reverse && g.time - g.last < (amount < threshold ? 480 : 150)) return;
      g.sum += amount;
      if (g.sum < threshold) return;
      g.sum = browse && amount < threshold ? g.sum - threshold : 0;
      g.last = g.time;
      step(direction);
    };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  });
  return ref;
}

export function useWheelChoice<T>(choices: readonly T[], current: T, select: (choice: T) => void, disabled = false) {
  const index = choices.indexOf(current);
  return useWheelStep(disabled || index < 0 || choices.length < 2 ? null :
    direction => select(choices[(index + direction + choices.length) % choices.length]));
}
