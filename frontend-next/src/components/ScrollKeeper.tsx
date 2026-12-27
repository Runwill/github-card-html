import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

interface Visit {
  top: number;
  values: Map<string, unknown>;
  offsets: Map<string, [number, number]>;
}

interface PanelContext {
  visit: Visit;
  returning: boolean;
  destination: (path: string) => string;
}

const Panel = createContext<PanelContext | null>(null);
export const usePanel = () => useContext(Panel)!;

// Only the workspace tabs resume a panel. A search result or a definition link
// starts a new visit; Back/Forward must restore that particular history entry.
export function ScrollKeeper({ children }: { children: ReactNode }) {
  const { mode, user } = useAuth();
  const { key, pathname, search, state } = useLocation();
  const path = pathname.replace(/\/$/, '');
  const action = useNavigationType();
  const memory = useMemo(() => ({
    panels: new Map<string, { visit: Visit; url: string }>(),
    history: new Map<string, Visit>(),
    current: { path: '', key: '' },
  }), [mode, user]);

  const panel = useMemo(() => {
    const same = path === memory.current.path;
    const previous = memory.panels.get(path)?.visit;
    const saved = action === 'POP' ? memory.history.get(key) : state?.resumePanel ? previous : undefined;
    // In-panel filters replace the URL. Keep the live controls and let the
    // filter itself decide which lists need to start over.
    const visit: Visit = same && action === 'REPLACE' && previous ? previous : {
      top: saved?.top ?? (same ? window.scrollY : 0),
      // The draft and its undo stack are a single live document, not history snapshots.
      values: path === '/draft' && previous ? previous.values : new Map(saved?.values),
      offsets: new Map(saved?.offsets),
    };
    return {
      visit, returning: !!saved,
      destination: (route: string) => memory.panels.get(route)?.url ?? route,
    };
  }, [memory, key, action, path, state]);

  useLayoutEffect(() => {
    // Do not replay deep-link jumps or carry unrelated parameters into tab URLs.
    const params = new URLSearchParams(search);
    for (const name of [...params.keys()]) {
      if (!['q', 'type', 'item', 'position', 'permissionsView', 'permissionUser'].includes(name)
        && !(name === 'at' && path === '/cards')) params.delete(name);
    }
    if (action === 'REPLACE') memory.history.delete(memory.current.key);
    memory.current = { path, key };
    memory.history.set(key, panel.visit);
    if (memory.history.size > 100) memory.history.delete(memory.history.keys().next().value!);
    // Detail documents live in the bounded history, not the persistent set of workspace tabs.
    if (!path.startsWith('/tokens/')) memory.panels.set(path, { visit: panel.visit, url: path + (params.size ? '?' + params : '') });
  }, [memory, panel, key, path, search, action]);

  return <Panel.Provider value={panel}>
    <WindowPosition visit={panel.visit} />
    {children}
  </Panel.Provider>;
}

// This sibling precedes the outlet: its cleanup still sees the old document
// height, even if the next page is short or the last scroll event is pending.
function WindowPosition({ visit }: { visit: Visit }) {
  useLayoutEffect(() => {
    history.scrollRestoration = 'manual';
    const restore = () => window.scrollTo({ top: visit.top, behavior: 'instant' });
    restore();
    // A lazy list may initially contain only a loading message. Stop retrying
    // as soon as it fits or the reader takes over.
    const events = new AbortController();
    if (window.scrollY + 1 < visit.top) {
      const stop = () => events.abort();
      const observer = new ResizeObserver(() => {
        restore();
        if (window.scrollY + 1 >= visit.top) stop();
      });
      events.signal.addEventListener('abort', () => observer.disconnect());
      observer.observe(document.body);
      for (const event of ['wheel', 'pointerdown', 'keydown', 'touchstart']) {
        window.addEventListener(event, stop, { passive: true, signal: events.signal });
      }
    }
    return () => {
      events.abort();
      visit.top = window.scrollY;
    };
  }, [visit]);
  return null;
}

// Opt in only durable reading/editing choices, never dialogs or pending writes.
export function usePanelState<T>(name: string, initial: T | (() => T)) {
  const { visit } = usePanel();
  const read = () => visit.values.has(name) ? visit.values.get(name) as T
    : typeof initial === 'function' ? (initial as () => T)() : initial;
  const [owner, setOwner] = useState(visit);
  const [value, setValue] = useState<T>(read);
  // Rules and skills intentionally share their mounted dial across routes.
  if (owner !== visit) {
    setOwner(visit);
    setValue(read);
  }
  useLayoutEffect(() => { visit.values.set(name, value); }, [visit, name, value]);
  return [value, setValue] as const;
}

export function usePanelScroll<T extends HTMLElement>(name: string, ref?: RefObject<T | null>, ready = true) {
  const { visit } = usePanel();
  return useMemo(() => (element: T | null) => {
    if (!element) return;
    if (ref) ref.current = element;
    const offset = ready && visit.offsets.get(name);
    const save = () => {
      if (ready && element.clientHeight) visit.offsets.set(name, [element.scrollLeft, element.scrollTop]);
    };
    // The mobile result list can be hidden and the graph detail is filled
    // imperatively after mount. Wait for their first measurable layout.
    let observer: ResizeObserver | undefined;
    if (offset && (offset[0] || offset[1])) {
      const restore = () => {
        if (!element.clientHeight) return;
        observer?.disconnect();
        element.scrollTo({ left: offset[0], top: offset[1], behavior: 'instant' });
      };
      if (element.clientHeight) restore();
      else {
        observer = new ResizeObserver(restore);
        observer.observe(element);
      }
    }
    if (ready) element.addEventListener('scroll', save);
    return () => {
      observer?.disconnect();
      element.removeEventListener('scroll', save);
      save();
      if (ref) ref.current = null;
    };
  }, [visit, name, ref, ready]);
}
