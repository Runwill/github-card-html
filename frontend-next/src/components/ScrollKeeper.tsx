import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * Window scroll memory for the data-less browser router.
 *
 * - PUSH to another path resets to the top.
 * - REPLACE/PUSH that only changes the query keeps the current position.
 * - POP restores the position captured for that history entry.
 * - A scroll listener records positions for the active entry, so moving to a
 *   short page cannot overwrite the long page's position with a clamped value.
 */
export function ScrollKeeper() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const activeKey = useRef(location.key);
  const previousPath = useRef(location.pathname);
  const positions = useRef(new Map<string, number>());
  const allowSave = useRef(true);
  const frames = useRef<number[]>([]);

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    const onScroll = () => {
      if (allowSave.current) positions.current.set(activeKey.current, window.scrollY);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    frames.current.forEach((frame) => cancelAnimationFrame(frame));
    frames.current = [];

    if (activeKey.current === location.key) {
      previousPath.current = location.pathname;
      positions.current.set(location.key, window.scrollY);
      return;
    }

    allowSave.current = false;
    activeKey.current = location.key;
    const source = previousPath.current;
    const samePath = source === location.pathname;
    previousPath.current = location.pathname;

    if (navigationType === 'POP') {
      const saved = positions.current.get(location.key) ?? 0;
      const first = requestAnimationFrame(() => {
        window.scrollTo(0, saved);
        const second = requestAnimationFrame(() => {
          window.scrollTo(0, saved);
          if (location.pathname === '/tokens' && source.startsWith('/tokens/')) {
            const row = Array.from(document.querySelectorAll<HTMLAnchorElement>('.lexicon-row'))
              .find(link => link.pathname.endsWith(source));
            if (row) {
              row.focus({ preventScroll: true });
              const rect = row.getBoundingClientRect();
              const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
              if (rect.bottom <= header || rect.top >= innerHeight) row.scrollIntoView({ block: 'center' });
              row.dataset.returned = 'true';
            }
          }
          allowSave.current = true;
          positions.current.set(location.key, window.scrollY);
        });
        frames.current.push(second);
      });
      frames.current.push(first);
      return;
    }

    if (samePath) {
      positions.current.set(location.key, window.scrollY);
      allowSave.current = true;
      return;
    }

    window.scrollTo(0, 0);
    positions.current.set(location.key, 0);
    allowSave.current = true;
  }, [location.key, location.pathname, navigationType]);

  useEffect(() => () => {
    frames.current.forEach((frame) => cancelAnimationFrame(frame));
  }, []);

  return null;
}
